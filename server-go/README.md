# MD Studio Share API — Go

A dependency-free Go implementation of the sharing API. It is intended for
Aliyun Function Compute custom runtime: the code package contains a Linux
`bootstrap` script and the static Go binary; FC runs `bash bootstrap`.

## Why Go

- Smaller runtime footprint than the Node function.
- Faster process start on cold invocation.
- No `node_modules`; the binary is self-contained.
- Same OSS V1 + STS signed requests as the Node implementation.

FC still has its own runtime/base startup overhead, so Go improves the process
portion, not the whole platform cold-start time.

## API

Same routes as `../server`:

```text
GET    /api/health
POST   /api/shares
GET    /api/shares/:id
GET    /api/shares/:id/raw
GET    /api/shares/:id/assets/:assetId
DELETE /api/shares/:id
GET    /s/:id                 -> redirect to SHARE_READER_URL
```

`POST /api/shares` accepts optional images:

```json
{
  "markdown": "# Note\n\n![alt](assets/photo.png)",
  "title": "Note",
  "expiresIn": 86400,
  "download": true,
  "assets": [
    {
      "path": "assets/photo.png",
      "name": "photo.png",
      "type": "image/png",
      "data": "base64..."
    }
  ]
}
```

The API stores assets under `<id>/assets/<sha256>.<ext>` in OSS and rewrites
matching Markdown/HTML image URLs to:

```text
/api/shares/<id>/assets/<sha256>.<ext>
```

The reader prefixes those relative URLs with the API base. Allowed image types
are PNG, JPEG, WebP and GIF; SVG is rejected. Limits: 20 images, 6 MB each,
24 MB total.

## Build for FC

```bash
cd server-go
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 \
  go build -trimpath -ldflags '-s -w' -o mdstudio-share .
```

Package `bootstrap` + `mdstudio-share` as a zip. `bootstrap` contains:

```bash
#!/bin/bash
chmod +x ./mdstudio-share
exec ./mdstudio-share
```

Deploy with start command:

```text
bash bootstrap
```

Environment: `OSS_BUCKET`, `OSS_REGION` (e.g. `cn-hangzhou`), `OSS_PREFIX`,
`SHARE_UPLOAD_TOKEN`, `SHARE_READER_URL`, `PORT=9000`, `HOST=0.0.0.0`.
The FC function role supplies `ALIBABA_CLOUD_ACCESS_KEY_ID`,
`ALIBABA_CLOUD_ACCESS_KEY_SECRET` and `ALIBABA_CLOUD_SECURITY_TOKEN`; no
permanent AK is stored.

## Local checks

```bash
go test ./...
go vet ./...
```
