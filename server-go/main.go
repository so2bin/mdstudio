package main

import (
	"bytes"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"path"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	formatVersion   = "mdstudio.share/1"
	rendererVersion = "mdstudio-share/1"
	maxMarkdown     = 1 << 20
	maxAsset        = 6 << 20
	maxAssetTotal   = 24 << 20
	maxAssets       = 20
	maxTTL          = 30 * 24 * time.Hour
)

type Config struct {
	Host            string
	Port            string
	BaseURL         string
	ReaderURL       string
	Bucket          string
	Endpoint        string
	Region          string
	Prefix          string
	AccessKeyID     string
	AccessKeySecret string
	SecurityToken   string
	UploadToken     string
	InviteCode      string
	MaxAssets       int
	MaxAssetBytes   int64
}

type Server struct {
	cfg    Config
	client *http.Client
	oss    *ossClient
	rateMu sync.Mutex
	rates  map[string][]time.Time
}

type AssetUpload struct {
	Path string `json:"path"`
	Name string `json:"name"`
	Type string `json:"type"`
	Data string `json:"data"`
}

type AssetMeta struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Type string `json:"type"`
	Size int64  `json:"size"`
}

type Meta struct {
	Format     string      `json:"format"`
	SpaceID    string      `json:"spaceId,omitempty"`
	ID         string      `json:"id"`
	Title      string      `json:"title"`
	Excerpt    string      `json:"excerpt"`
	Tags       []string    `json:"tags"`
	Date       string      `json:"date"`
	CreatedAt  int64       `json:"createdAt"`
	ExpiresAt  int64       `json:"expiresAt"`
	Size       int         `json:"size"`
	SHA256     string      `json:"sha256"`
	Download   bool        `json:"download"`
	Renderer   string      `json:"renderer"`
	DeleteHash string      `json:"deleteHash"`
	Assets     []AssetMeta `json:"assets,omitempty"`
}

type assetData struct {
	Path string
	Meta AssetMeta
	Body []byte
}

type Space struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Email     string `json:"email,omitempty"`
	CreatedAt int64  `json:"createdAt"`
	TokenHash string `json:"tokenHash"`
}

type spaceRequest struct {
	Name   string `json:"name"`
	Email  string `json:"email"`
	Invite string `json:"invite"`
}

type createRequest struct {
	Markdown  string        `json:"markdown"`
	Title     string        `json:"title"`
	ExpiresIn int64         `json:"expiresIn"`
	Download  bool          `json:"download"`
	Assets    []AssetUpload `json:"assets"`
}

func env(key, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(key)); value != "" {
		return value
	}
	return fallback
}

func loadConfig() (Config, error) {
	cfg := Config{
		Host:            env("HOST", "0.0.0.0"),
		Port:            env("PORT", "9000"),
		BaseURL:         strings.TrimRight(os.Getenv("SHARE_BASE_URL"), "/"),
		ReaderURL:       strings.TrimRight(os.Getenv("SHARE_READER_URL"), "/"),
		Bucket:          os.Getenv("OSS_BUCKET"),
		Endpoint:        strings.TrimRight(os.Getenv("OSS_ENDPOINT"), "/"),
		Region:          os.Getenv("OSS_REGION"),
		Prefix:          strings.Trim(os.Getenv("OSS_PREFIX"), "/"),
		AccessKeyID:     firstNonEmpty(os.Getenv("OSS_ACCESS_KEY_ID"), os.Getenv("ALIBABA_CLOUD_ACCESS_KEY_ID")),
		AccessKeySecret: firstNonEmpty(os.Getenv("OSS_ACCESS_KEY_SECRET"), os.Getenv("ALIBABA_CLOUD_ACCESS_KEY_SECRET")),
		SecurityToken:   firstNonEmpty(os.Getenv("OSS_SECURITY_TOKEN"), os.Getenv("ALIBABA_CLOUD_SECURITY_TOKEN")),
		UploadToken:     os.Getenv("SHARE_UPLOAD_TOKEN"),
		MaxAssets:       maxAssets,
		MaxAssetBytes:   maxAsset,
	}
	if cfg.Prefix == "" {
		cfg.Prefix = "mdstudio/shares"
	}
	if cfg.Endpoint == "" && cfg.Region != "" {
		cfg.Endpoint = "oss-" + cfg.Region + ".aliyuncs.com"
	}
	cfg.Endpoint = strings.TrimPrefix(strings.TrimPrefix(cfg.Endpoint, "https://"), "http://")
	cfg.Endpoint = strings.TrimRight(cfg.Endpoint, "/")
	if cfg.Bucket == "" || cfg.Endpoint == "" {
		return cfg, errors.New("OSS_BUCKET and OSS_REGION or OSS_ENDPOINT are required")
	}
	if cfg.AccessKeyID == "" || cfg.AccessKeySecret == "" {
		return cfg, errors.New("OSS credentials or FC role credentials are required")
	}
	return cfg, nil
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return strings.TrimSpace(value)
		}
	}
	return ""
}

func newID() string {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(buf)
}

func newToken() string {
	buf := make([]byte, 24)
	if _, err := rand.Read(buf); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(buf)
}

func tokenHash(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func nowMS() int64 { return time.Now().UnixMilli() }

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.setCORS(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	// Keep the API and asset endpoint compact; the static reader is on Pages.
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	p := r.URL.Path
	switch {
	case p == "/api/health" && r.Method == http.MethodGet:
		s.handleHealth(w)
	case p == "/api/spaces" && r.Method == http.MethodPost:
		s.handleCreateSpace(w, r)
	case p == "/api/shares" && r.Method == http.MethodPost:
		s.handleCreate(w, r)
	case strings.HasPrefix(p, "/api/shares/"):
		s.handleShare(w, r, strings.TrimPrefix(p, "/api/shares/"))
	case strings.HasPrefix(p, "/s/"):
		s.handleLegacyShare(w, r, strings.TrimPrefix(p, "/s/"))
	default:
		s.writeError(w, http.StatusNotFound, "Not found")
	}
}

func (s *Server) setCORS(w http.ResponseWriter) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Share-Token")
	w.Header().Set("Access-Control-Max-Age", "600")
}

func bearerToken(r *http.Request) string {
	auth := strings.TrimSpace(r.Header.Get("Authorization"))
	if strings.HasPrefix(strings.ToLower(auth), "bearer ") {
		auth = strings.TrimSpace(auth[7:])
	}
	if auth == "" {
		auth = strings.TrimSpace(r.Header.Get("X-Share-Token"))
	}
	return auth
}

func (s *Server) resolveSpace(r *http.Request) (string, bool) {
	token := bearerToken(r)
	if token == "" {
		if s.cfg.UploadToken == "" {
			return "default", true
		}
		return "", false
	}
	if s.cfg.UploadToken != "" && token == s.cfg.UploadToken {
		return "default", true
	}
	id, err := s.oss.getSpaceByToken(tokenHash(token))
	if err != nil {
		log.Printf("resolve space token: %v", err)
		return "", false
	}
	if id == "" {
		return "", false
	}
	return id, true
}

func (s *Server) apiBaseURL(r *http.Request) string {
	if s.cfg.BaseURL != "" {
		return strings.TrimRight(s.cfg.BaseURL, "/")
	}
	scheme := "https"
	if forwarded := r.Header.Get("X-Forwarded-Proto"); forwarded != "" {
		scheme = strings.TrimSpace(strings.Split(forwarded, ",")[0])
	}
	host := r.Host
	if forwarded := r.Header.Get("X-Forwarded-Host"); forwarded != "" {
		host = strings.TrimSpace(strings.Split(forwarded, ",")[0])
	}
	return scheme + "://" + host
}

func (s *Server) clientIP(r *http.Request) string {
	if forwarded := r.Header.Get("X-Forwarded-For"); forwarded != "" {
		return strings.TrimSpace(strings.Split(forwarded, ",")[0])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func (s *Server) rateLimit(ip string) bool {
	s.rateMu.Lock()
	defer s.rateMu.Unlock()
	if s.rates == nil {
		s.rates = map[string][]time.Time{}
	}
	cutoff := time.Now().Add(-time.Hour)
	entries := s.rates[ip]
	kept := entries[:0]
	for _, entry := range entries {
		if entry.After(cutoff) {
			kept = append(kept, entry)
		}
	}
	if len(kept) >= 40 {
		s.rates[ip] = kept
		return false
	}
	s.rates[ip] = append(kept, time.Now())
	return true
}

func (s *Server) handleHealth(w http.ResponseWriter) {
	probe := s.oss.probe()
	status := "ok"
	if err := probe; err != nil {
		status = "degraded"
	}
	s.writeJSON(w, http.StatusOK, map[string]any{
		"ok":      status == "ok",
		"service": "mdstudio-share-go",
		"version": "2.0.0",
		"storage": "oss",
		"detail":  probeError(probe),
	})
}

func probeError(err error) string {
	if err != nil {
		return err.Error()
	}
	return ""
}

func (s *Server) handleCreateSpace(w http.ResponseWriter, r *http.Request) {
	if !s.rateLimit(s.clientIP(r)) {
		s.writeError(w, http.StatusTooManyRequests, "Too many space requests from this address")
		return
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, 32<<10))
	if err != nil {
		s.writeError(w, http.StatusBadRequest, "Could not read request body")
		return
	}
	var req spaceRequest
	if err := json.Unmarshal(body, &req); err != nil {
		s.writeError(w, http.StatusBadRequest, "The request body is not valid JSON")
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	req.Email = strings.TrimSpace(req.Email)
	req.Invite = strings.TrimSpace(req.Invite)
	if len([]rune(req.Name)) < 2 || len([]rune(req.Name)) > 60 {
		s.writeError(w, http.StatusBadRequest, "Space name must be between 2 and 60 characters")
		return
	}
	if req.Email != "" && (!strings.Contains(req.Email, "@") || len(req.Email) > 160) {
		s.writeError(w, http.StatusBadRequest, "Please provide a valid email address or leave it blank")
		return
	}
	if s.cfg.InviteCode != "" && req.Invite != s.cfg.InviteCode {
		s.writeError(w, http.StatusForbidden, "A valid invite code is required")
		return
	}
	id := newID()
	token := newToken()
	space := Space{ID: id, Name: req.Name, Email: req.Email, CreatedAt: nowMS(), TokenHash: tokenHash(token)}
	if err := s.oss.putSpace(space); err != nil {
		log.Printf("put space: %v", err)
		s.writeError(w, http.StatusBadGateway, "Could not create the space")
		return
	}
	s.writeJSON(w, http.StatusCreated, map[string]any{
		"spaceId":   id,
		"name":      space.Name,
		"endpoint":  s.apiBaseURL(r),
		"readerUrl": s.cfg.ReaderURL,
		"token":     token,
		"createdAt": space.CreatedAt,
	})
}

func (s *Server) handleCreate(w http.ResponseWriter, r *http.Request) {
	spaceID, ok := s.resolveSpace(r)
	if !ok {
		s.writeError(w, http.StatusUnauthorized, "A valid upload token is required")
		return
	}
	if !s.rateLimit(s.clientIP(r)) {
		s.writeError(w, http.StatusTooManyRequests, "Too many shares from this address")
		return
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, 40<<20))
	if err != nil {
		s.writeError(w, http.StatusBadRequest, "Could not read request body")
		return
	}
	var req createRequest
	if err := json.Unmarshal(body, &req); err != nil {
		s.writeError(w, http.StatusBadRequest, "The request body is not valid JSON")
		return
	}
	req.Markdown = strings.TrimSpace(req.Markdown)
	if req.Markdown == "" {
		s.writeError(w, http.StatusBadRequest, "The note is empty")
		return
	}
	markdownBytes := []byte(req.Markdown)
	if len(markdownBytes) > maxMarkdown {
		s.writeError(w, http.StatusRequestEntityTooLarge, "The note is larger than the 1 MB limit")
		return
	}
	assets, err := validateAssets(req.Assets, s.cfg.MaxAssets, s.cfg.MaxAssetBytes)
	if err != nil {
		s.writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	ttl := allowedTTL(req.ExpiresIn)
	id := newID()
	createdAt := nowMS()
	title, excerpt, tags, date := deriveMeta(req.Markdown, req.Title)
	meta := Meta{
		Format:     formatVersion,
		ID:         id,
		Title:      title,
		Excerpt:    excerpt,
		Tags:       tags,
		Date:       date,
		CreatedAt:  createdAt,
		ExpiresAt:  createdAt + ttl.Milliseconds(),
		Size:       len(markdownBytes),
		SHA256:     sha256Hex(markdownBytes),
		Download:   req.Download,
		Renderer:   rendererVersion,
		DeleteHash: tokenHash(newToken()), // replaced below with the real token hash
		Assets:     nil,
	}
	if spaceID != "" && spaceID != "default" {
		meta.SpaceID = spaceID
	}
	deleteToken := newToken()
	meta.DeleteHash = tokenHash(deleteToken)
	rewritten := rewriteAssets(req.Markdown, id, assets)
	meta.Size = len([]byte(rewritten))
	meta.SHA256 = sha256Hex([]byte(rewritten))
	for _, asset := range assets {
		meta.Assets = append(meta.Assets, asset.Meta)
	}
	if err := s.oss.putShare(meta, rewritten, assets); err != nil {
		log.Printf("put share: %v", err)
		s.writeError(w, http.StatusBadGateway, "Could not write the share to OSS")
		return
	}
	url := s.shareURL(r, id)
	s.writeJSON(w, http.StatusCreated, map[string]any{
		"id":          id,
		"url":         url,
		"createdAt":   meta.CreatedAt,
		"expiresAt":   meta.ExpiresAt,
		"deleteToken": deleteToken,
	})
}

func allowedTTL(requested int64) time.Duration {
	switch requested {
	case 3600, 86400, 604800:
		return time.Duration(requested) * time.Second
	default:
		return 24 * time.Hour
	}
}

func (s *Server) shareURL(r *http.Request, id string) string {
	if s.cfg.ReaderURL != "" {
		return s.cfg.ReaderURL + "?id=" + url.QueryEscape(id)
	}
	base := s.cfg.BaseURL
	if base == "" {
		scheme := "https"
		if forwarded := r.Header.Get("X-Forwarded-Proto"); forwarded != "" {
			scheme = strings.TrimSpace(strings.Split(forwarded, ",")[0])
		}
		host := r.Host
		if forwarded := r.Header.Get("X-Forwarded-Host"); forwarded != "" {
			host = strings.TrimSpace(strings.Split(forwarded, ",")[0])
		}
		base = scheme + "://" + host
	}
	return strings.TrimRight(base, "/") + "/s/" + id
}

func (s *Server) handleShare(w http.ResponseWriter, r *http.Request, rest string) {
	parts := strings.Split(strings.Trim(rest, "/"), "/")
	if len(parts) == 0 || !validID(parts[0]) {
		s.writeError(w, http.StatusBadRequest, "Invalid share id")
		return
	}
	id := parts[0]
	if len(parts) == 1 {
		switch r.Method {
		case http.MethodGet:
			s.handleShareJSON(w, id)
		case http.MethodDelete:
			s.handleDelete(w, r, id)
		default:
			w.Header().Set("Allow", "GET, DELETE, OPTIONS")
			s.writeError(w, http.StatusMethodNotAllowed, "Method not allowed")
		}
		return
	}
	if len(parts) == 2 && parts[1] == "raw" && r.Method == http.MethodGet {
		s.handleRaw(w, id)
		return
	}
	if len(parts) == 3 && parts[1] == "assets" && r.Method == http.MethodGet {
		s.handleAsset(w, id, parts[2])
		return
	}
	s.writeError(w, http.StatusNotFound, "Not found")
}

func (s *Server) handleLegacyShare(w http.ResponseWriter, r *http.Request, id string) {
	if !validID(id) {
		s.writeError(w, http.StatusBadRequest, "Invalid share id")
		return
	}
	if s.cfg.ReaderURL != "" {
		http.Redirect(w, r, s.cfg.ReaderURL+"?id="+url.QueryEscape(id), http.StatusFound)
		return
	}
	s.writeError(w, http.StatusNotFound, "Reader URL is not configured")
}

func validID(id string) bool {
	if len(id) < 16 || len(id) > 64 {
		return false
	}
	for _, c := range id {
		if !((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_') {
			return false
		}
	}
	return true
}

func (s *Server) liveMeta(id string) (Meta, bool, error) {
	meta, err := s.oss.getMeta(id)
	if err != nil {
		return Meta{}, false, err
	}
	if meta.ID == "" {
		return Meta{}, false, nil
	}
	if meta.ExpiresAt <= nowMS() {
		_ = s.oss.removeShare(meta)
		return Meta{}, false, errExpired
	}
	return meta, true, nil
}

var errExpired = errors.New("share expired")

func (s *Server) handleShareJSON(w http.ResponseWriter, id string) {
	meta, ok, err := s.liveMeta(id)
	if err != nil {
		if errors.Is(err, errExpired) {
			s.writeError(w, http.StatusGone, "This share has expired")
			return
		}
		s.writeError(w, http.StatusBadGateway, "Could not read the share")
		return
	}
	if !ok {
		s.writeError(w, http.StatusNotFound, "Share not found")
		return
	}
	markdown, err := s.oss.getObject(s.oss.noteKey(id))
	if err != nil {
		s.writeError(w, http.StatusBadGateway, "Could not read the note")
		return
	}
	if markdown == nil {
		s.writeError(w, http.StatusNotFound, "The Markdown source is missing")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	s.writeJSON(w, http.StatusOK, map[string]any{
		"id":        id,
		"title":     meta.Title,
		"markdown":  string(markdown),
		"createdAt": meta.CreatedAt,
		"expiresAt": meta.ExpiresAt,
		"download":  meta.Download,
	})
}

func (s *Server) handleRaw(w http.ResponseWriter, id string) {
	meta, ok, err := s.liveMeta(id)
	if err != nil || !ok {
		s.writeError(w, http.StatusNotFound, "Share not found")
		return
	}
	if !meta.Download {
		s.writeError(w, http.StatusForbidden, "The author did not publish the Markdown source")
		return
	}
	body, err := s.oss.getObject(s.oss.noteKey(id))
	if err != nil || body == nil {
		s.writeError(w, http.StatusNotFound, "The Markdown source is missing")
		return
	}
	w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
	w.Header().Set("Content-Disposition", "attachment; filename=\"share.md\"")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(body)
}

func (s *Server) handleDelete(w http.ResponseWriter, r *http.Request, id string) {
	meta, ok, err := s.liveMeta(id)
	if err != nil || !ok {
		s.writeError(w, http.StatusNotFound, "Share not found")
		return
	}
	token := strings.TrimSpace(r.Header.Get("X-Share-Token"))
	if token == "" {
		token = strings.TrimSpace(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer "))
	}
	if !hmac.Equal([]byte(tokenHash(token)), []byte(meta.DeleteHash)) {
		s.writeError(w, http.StatusForbidden, "A valid delete token is required")
		return
	}
	if err := s.oss.removeShare(meta); err != nil {
		s.writeError(w, http.StatusBadGateway, "Could not remove the share")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleAsset(w http.ResponseWriter, id, assetID string) {
	meta, ok, err := s.liveMeta(id)
	if err != nil || !ok {
		s.writeError(w, http.StatusNotFound, "Share not found")
		return
	}
	var asset *AssetMeta
	for i := range meta.Assets {
		if meta.Assets[i].ID == assetID {
			asset = &meta.Assets[i]
			break
		}
	}
	if asset == nil {
		s.writeError(w, http.StatusNotFound, "Image not found")
		return
	}
	body, err := s.oss.getObject(s.oss.assetKey(id, asset.ID))
	if err != nil || body == nil {
		s.writeError(w, http.StatusNotFound, "Image missing")
		return
	}
	w.Header().Set("Content-Type", asset.Type)
	w.Header().Set("Cache-Control", "private, max-age=3600")
	_, _ = w.Write(body)
}

func (s *Server) writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func (s *Server) writeError(w http.ResponseWriter, status int, message string) {
	s.writeJSON(w, status, map[string]string{"error": message})
}

// ---- asset upload ----

func validateAssets(inputs []AssetUpload, limit int, maxBytes int64) ([]assetData, error) {
	if limit <= 0 {
		limit = maxAssets
	}
	if len(inputs) > limit {
		return nil, fmt.Errorf("At most %d images can be shared", limit)
	}
	seen := map[string]bool{}
	total := int64(0)
	out := make([]assetData, 0, len(inputs))
	for _, input := range inputs {
		raw := strings.TrimSpace(input.Path)
		if raw == "" {
			continue
		}
		if seen[raw] {
			continue
		}
		seen[raw] = true
		data := strings.TrimSpace(input.Data)
		if idx := strings.Index(data, ","); strings.HasPrefix(data, "data:") && idx >= 0 {
			data = data[idx+1:]
		}
		decoded, err := base64.StdEncoding.DecodeString(data)
		if err != nil {
			return nil, fmt.Errorf("Invalid base64 image data for %s", raw)
		}
		if int64(len(decoded)) > maxBytes {
			return nil, fmt.Errorf("Image %s is larger than %d MB", raw, maxBytes>>20)
		}
		mime, ext, err := imageType(input.Name, input.Type, decoded)
		if err != nil {
			return nil, fmt.Errorf("%s: %v", raw, err)
		}
		total += int64(len(decoded))
		if total > maxAssetTotal {
			return nil, fmt.Errorf("Images exceed the 24 MB total limit")
		}
		sum := sha256.Sum256(decoded)
		id := hex.EncodeToString(sum[:]) + "." + ext
		out = append(out, assetData{
			Path: raw,
			Meta: AssetMeta{ID: id, Name: cleanName(input.Name), Type: mime, Size: int64(len(decoded))},
			Body: decoded,
		})
	}
	return out, nil
}

func cleanName(name string) string {
	name = path.Base(strings.TrimSpace(name))
	if name == "." || name == "/" || name == "" {
		return "image.png"
	}
	var b strings.Builder
	for _, c := range name {
		if (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '.' || c == '-' || c == '_' {
			b.WriteRune(c)
		}
	}
	if b.Len() == 0 {
		return "image.png"
	}
	return b.String()
}

func imageType(name, declared string, body []byte) (string, string, error) {
	declared = strings.ToLower(strings.TrimSpace(strings.Split(declared, ";")[0]))
	switch declared {
	case "image/png":
		return "image/png", "png", nil
	case "image/jpeg", "image/jpg":
		return "image/jpeg", "jpg", nil
	case "image/webp":
		return "image/webp", "webp", nil
	case "image/gif":
		return "image/gif", "gif", nil
	}
	// Never trust SVG; it can carry active content.
	if len(body) >= 8 && bytes.Equal(body[:8], []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}) {
		return "image/png", "png", nil
	}
	if len(body) >= 3 && body[0] == 0xff && body[1] == 0xd8 && body[2] == 0xff {
		return "image/jpeg", "jpg", nil
	}
	if len(body) >= 12 && string(body[:4]) == "RIFF" && string(body[8:12]) == "WEBP" {
		return "image/webp", "webp", nil
	}
	if len(body) >= 6 && (string(body[:6]) == "GIF87a" || string(body[:6]) == "GIF89a") {
		return "image/gif", "gif", nil
	}
	return "", "", fmt.Errorf("Unsupported image type %s", declared)
}

// ---- markdown metadata and URL rewriting ----

func deriveMeta(markdown, suppliedTitle string) (string, string, []string, string) {
	title := strings.TrimSpace(suppliedTitle)
	tags := []string{}
	date := ""
	lines := strings.Split(markdown, "\n")
	bodyStart := 0
	if len(lines) > 0 && strings.TrimSpace(lines[0]) == "---" {
		for i := 1; i < len(lines); i++ {
			if strings.TrimSpace(lines[i]) == "---" {
				for _, line := range lines[1:i] {
					parts := strings.SplitN(line, ":", 2)
					if len(parts) != 2 {
						continue
					}
					key := strings.ToLower(strings.TrimSpace(parts[0]))
					value := strings.TrimSpace(parts[1])
					switch key {
					case "title":
						if title == "" {
							title = strings.Trim(value, `"'`)
						}
					case "date":
						date = strings.Trim(value, `"'`)
					case "tags":
						tags = parseTags(value)
					}
				}
				bodyStart = i + 1
				break
			}
		}
	}
	if title == "" {
		for _, line := range lines[bodyStart:] {
			trimmed := strings.TrimSpace(line)
			if strings.HasPrefix(trimmed, "# ") {
				title = strings.TrimSpace(strings.TrimPrefix(trimmed, "# "))
				break
			}
		}
	}
	if title == "" {
		title = "Shared note"
	}
	excerpt := ""
	inFence := false
	for _, line := range lines[bodyStart:] {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "```") {
			inFence = !inFence
			continue
		}
		if inFence || trimmed == "" || strings.HasPrefix(trimmed, "#") || strings.HasPrefix(trimmed, ">") || strings.HasPrefix(trimmed, "|") || strings.HasPrefix(trimmed, "- ") || strings.HasPrefix(trimmed, "* ") || strings.HasPrefix(trimmed, "1. ") {
			continue
		}
		excerpt = trimmed
		break
	}
	if len([]rune(excerpt)) > 180 {
		excerpt = string([]rune(excerpt)[:180]) + "…"
	}
	return title, excerpt, tags, date
}

func parseTags(value string) []string {
	value = strings.Trim(value, "[]")
	parts := strings.FieldsFunc(value, func(r rune) bool { return r == ',' || r == '，' })
	out := []string{}
	for _, part := range parts {
		part = strings.Trim(strings.TrimSpace(part), `"'#`)
		if part != "" {
			out = append(out, part)
		}
	}
	return out
}

func rewriteAssets(markdown, shareID string, assets []assetData) string {
	sorted := append([]assetData(nil), assets...)
	sort.Slice(sorted, func(i, j int) bool { return len(sorted[i].Path) > len(sorted[j].Path) })
	for _, asset := range sorted {
		assetURL := "/api/shares/" + shareID + "/assets/" + asset.Meta.ID
		for _, variant := range []string{
			"](" + asset.Path,
			"](<" + asset.Path,
			`src="` + asset.Path + `"`,
			`src='` + asset.Path + `'`,
		} {
			markdown = strings.ReplaceAll(markdown, variant, variantReplacement(variant, asset.Path, assetURL))
		}
	}
	return markdown
}

func variantReplacement(variant, oldPath, assetURL string) string {
	switch {
	case strings.HasPrefix(variant, "]("):
		return "](" + assetURL
	case strings.HasPrefix(variant, `src="`):
		return `src="` + assetURL + `"`
	default:
		return `src='` + assetURL + `'`
	}
}

func sha256Hex(body []byte) string {
	sum := sha256.Sum256(body)
	return hex.EncodeToString(sum[:])
}

// ---- OSS V1 client ----

type ossClient struct {
	cfg      Config
	endpoint string
	host     string
	client   *http.Client
}

func newOSS(cfg Config) *ossClient {
	return &ossClient{
		cfg:      cfg,
		endpoint: cfg.Endpoint,
		host:     cfg.Bucket + "." + cfg.Endpoint,
		client:   &http.Client{Timeout: 25 * time.Second},
	}
}

func (o *ossClient) objectKey(name string) string {
	return strings.Trim(o.cfg.Prefix, "/") + "/" + strings.TrimLeft(name, "/")
}

func (o *ossClient) noteKey(id string) string { return o.objectKey(id + "/note.md") }
func (o *ossClient) metaKey(id string) string { return o.objectKey(id + "/meta.json") }
func (o *ossClient) assetKey(id, assetID string) string {
	return o.objectKey(id + "/assets/" + assetID)
}
func (o *ossClient) spaceKey(id string) string { return o.objectKey("_spaces/" + id + ".json") }
func (o *ossClient) tokenKey(hash string) string {
	return o.objectKey("_spaces/tokens/" + hash + ".json")
}

func (o *ossClient) putSpace(space Space) error {
	metaBody, err := json.Marshal(space)
	if err != nil {
		return err
	}
	indexBody, err := json.Marshal(map[string]string{"spaceId": space.ID})
	if err != nil {
		return err
	}
	if err := o.request(http.MethodPut, o.tokenKey(space.TokenHash), indexBody, "application/json; charset=utf-8"); err != nil {
		return err
	}
	return o.request(http.MethodPut, o.spaceKey(space.ID), metaBody, "application/json; charset=utf-8")
}

func (o *ossClient) getSpaceByToken(hash string) (string, error) {
	body, err := o.getObject(o.tokenKey(hash))
	if err != nil || body == nil {
		return "", err
	}
	var index struct {
		SpaceID string `json:"spaceId"`
	}
	if err := json.Unmarshal(body, &index); err != nil {
		return "", err
	}
	return index.SpaceID, nil
}

func (o *ossClient) putShare(meta Meta, markdown string, assets []assetData) error {
	put := func(key string, body []byte, contentType string) error {
		return o.request(http.MethodPut, key, body, contentType)
	}
	for _, asset := range assets {
		if err := put(o.assetKey(meta.ID, asset.Meta.ID), asset.Body, asset.Meta.Type); err != nil {
			return err
		}
	}
	if err := put(o.noteKey(meta.ID), []byte(markdown), "text/markdown; charset=utf-8"); err != nil {
		return err
	}
	metaBody, err := json.Marshal(meta)
	if err != nil {
		return err
	}
	if err := put(o.metaKey(meta.ID), metaBody, "application/json; charset=utf-8"); err != nil {
		_ = o.request(http.MethodDelete, o.noteKey(meta.ID), nil, "")
		return err
	}
	return nil
}

func (o *ossClient) getMeta(id string) (Meta, error) {
	body, err := o.getObject(o.metaKey(id))
	if err != nil || body == nil {
		return Meta{}, err
	}
	var meta Meta
	if err := json.Unmarshal(body, &meta); err != nil {
		return Meta{}, err
	}
	return meta, nil
}

func (o *ossClient) getObject(key string) ([]byte, error) {
	status, body, _, err := o.do(http.MethodGet, key, nil, "")
	if err != nil {
		return nil, err
	}
	if status == http.StatusNotFound {
		return nil, nil
	}
	return body, nil
}

func (o *ossClient) removeShare(meta Meta) error {
	if err := o.request(http.MethodDelete, o.noteKey(meta.ID), nil, ""); err != nil {
		return err
	}
	for _, asset := range meta.Assets {
		_ = o.request(http.MethodDelete, o.assetKey(meta.ID, asset.ID), nil, "")
	}
	return o.request(http.MethodDelete, o.metaKey(meta.ID), nil, "")
}

func (o *ossClient) probe() error {
	status, _, _, err := o.do(http.MethodGet, o.objectKey(".mdstudio-probe"), nil, "")
	if err != nil {
		return err
	}
	if status == 404 || status == 200 {
		return nil
	}
	return fmt.Errorf("OSS probe returned HTTP %d", status)
}

func (o *ossClient) request(method, key string, body []byte, contentType string) error {
	status, _, _, err := o.do(method, key, body, contentType)
	if err != nil {
		return err
	}
	if status < 200 || status >= 300 {
		return fmt.Errorf("OSS %s %s returned HTTP %d", method, key, status)
	}
	return nil
}

func (o *ossClient) do(method, key string, body []byte, contentType string) (int, []byte, string, error) {
	date := time.Now().UTC().Format(http.TimeFormat)
	headers := map[string]string{}
	if o.cfg.SecurityToken != "" {
		headers["x-oss-security-token"] = o.cfg.SecurityToken
	}
	canonicalHeaders := canonicalOssHeaders(headers)
	resource := "/" + o.cfg.Bucket + "/" + key
	stringToSign := strings.Join([]string{
		strings.ToUpper(method),
		"",
		contentType,
		date,
		canonicalHeaders + resource,
	}, "\n")
	mac := hmac.New(sha1.New, []byte(o.cfg.AccessKeySecret))
	_, _ = mac.Write([]byte(stringToSign))
	signature := base64.StdEncoding.EncodeToString(mac.Sum(nil))

	requestURL := "https://" + o.host + "/" + strings.TrimLeft(key, "/")
	req, err := http.NewRequest(method, requestURL, bytes.NewReader(body))
	if err != nil {
		return 0, nil, "", err
	}
	req.Host = o.host
	req.Header.Set("Date", date)
	req.Header.Set("Authorization", "OSS "+o.cfg.AccessKeyID+":"+signature)
	for name, value := range headers {
		req.Header.Set(name, value)
	}
	if body != nil {
		req.Header.Set("Content-Type", contentType)
		req.ContentLength = int64(len(body))
	}
	resp, err := o.client.Do(req)
	if err != nil {
		return 0, nil, "", err
	}
	defer resp.Body.Close()
	payload, err := io.ReadAll(io.LimitReader(resp.Body, 25<<20))
	if err != nil {
		return resp.StatusCode, nil, "", err
	}
	if resp.StatusCode >= 400 && resp.StatusCode != http.StatusNotFound {
		return resp.StatusCode, payload, resp.Header.Get("Content-Type"), fmt.Errorf("OSS HTTP %d: %s", resp.StatusCode, string(payload))
	}
	return resp.StatusCode, payload, resp.Header.Get("Content-Type"), nil
}

func canonicalOssHeaders(headers map[string]string) string {
	names := make([]string, 0, len(headers))
	for name := range headers {
		if strings.HasPrefix(strings.ToLower(name), "x-oss-") {
			names = append(names, name)
		}
	}
	sort.Slice(names, func(i, j int) bool { return strings.ToLower(names[i]) < strings.ToLower(names[j]) })
	var b strings.Builder
	for _, name := range names {
		b.WriteString(strings.ToLower(name))
		b.WriteString(":")
		b.WriteString(strings.TrimSpace(headers[name]))
		b.WriteString("\n")
	}
	return b.String()
}

func main() {
	cfg, err := loadConfig()
	if err != nil {
		log.Fatal(err)
	}
	server := &Server{cfg: cfg, oss: newOSS(cfg), client: &http.Client{Timeout: 30 * time.Second}}
	addr := net.JoinHostPort(cfg.Host, cfg.Port)
	log.Printf("mdstudio-share-go listening on %s (bucket=%s, prefix=%s)", addr, cfg.Bucket, cfg.Prefix)
	log.Fatal(http.ListenAndServe(addr, server))
}
