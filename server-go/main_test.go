package main

import (
	"strings"
	"testing"
)

const onePixelPNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl9sAAAAASUVORK5CYII="

func TestRewriteAssets(t *testing.T) {
	assets := []assetData{
		{Path: "assets/desk.jpg", Meta: AssetMeta{ID: "aaa.jpg"}},
		{Path: "<img-path>", Meta: AssetMeta{ID: "bbb.png"}},
	}
	md := "![desk](assets/desk.jpg)\n<img src=\"<img-path>\">\n![desk2](./assets/desk.jpg)"
	out := rewriteAssets(md, "share123", assets)
	if strings.Contains(out, "![desk](assets/desk.jpg)") {
		t.Fatalf("markdown image path was not rewritten: %s", out)
	}
	if !strings.Contains(out, "/api/shares/share123/assets/aaa.jpg") {
		t.Fatalf("rewritten URL missing: %s", out)
	}
	if !strings.Contains(out, "/api/shares/share123/assets/bbb.png") {
		t.Fatalf("HTML image URL missing: %s", out)
	}
	if !strings.Contains(out, "./assets/desk.jpg") {
		t.Fatalf("the ./ variant should remain for the desktop resolver: %s", out)
	}
}

func TestValidateAssetsAndType(t *testing.T) {
	assets, err := validateAssets([]AssetUpload{{
		Path: "assets/a.png",
		Name: "a.png",
		Type: "image/png",
		Data: onePixelPNG,
	}}, 20, maxAsset)
	if err != nil {
		t.Fatal(err)
	}
	if len(assets) != 1 || assets[0].Meta.Type != "image/png" || assets[0].Meta.ID == "" {
		t.Fatalf("unexpected asset: %+v", assets)
	}
	if _, err := validateAssets([]AssetUpload{{
		Path: "assets/x.svg", Name: "x.svg", Type: "image/svg+xml", Data: "PHN2Zz48L3N2Zz4=",
	}}, 20, maxAsset); err == nil {
		t.Fatal("SVG must be rejected")
	}
}

func TestDeriveMeta(t *testing.T) {
	md := "---\ntitle: 示例标题\ntags: essays, 中文\ndate: Dec 12, 2026\n---\n\n这是第一段。\n\n## 小节\n"
	title, excerpt, tags, date := deriveMeta(md, "")
	if title != "示例标题" || excerpt != "这是第一段。" || date != "Dec 12, 2026" {
		t.Fatalf("unexpected meta: %q %q %q", title, excerpt, date)
	}
	if len(tags) != 2 || tags[0] != "essays" || tags[1] != "中文" {
		t.Fatalf("unexpected tags: %#v", tags)
	}
}

func TestCanonicalOssHeaders(t *testing.T) {
	headers := map[string]string{
		"x-oss-security-token": "token",
		"X-OSS-Meta-B":         "b",
		"x-oss-meta-a":         "a",
	}
	got := canonicalOssHeaders(headers)
	want := "x-oss-meta-a:a\nx-oss-meta-b:b\nx-oss-security-token:token\n"
	if got != want {
		t.Fatalf("canonical headers mismatch:\n%q\nwant\n%q", got, want)
	}
}

func TestAllowedTTL(t *testing.T) {
	if allowedTTL(3600).Seconds() != 3600 || allowedTTL(999).Seconds() != 86400 {
		t.Fatal("unexpected TTL policy")
	}
	if allowedTTL(604800).Seconds() != 604800 {
		t.Fatal("7-day TTL not accepted")
	}
}
