# Aliyun FC + OSS sharing deployment

Status: **deployed for personal testing**  
Region: `cn-hangzhou` (华东1 杭州)  
Date: 2026-12-12

## Architecture

```text
MD Studio desktop
  └─ right-click note → Share to cloud
       → POST https://markloom-share-dgkpoqusdk.cn-hangzhou.fcapp.run/api/shares
       → Function Compute (static Go binary, custom runtime)
       → private Aliyun OSS bucket
            markloom-shares-202612132130/mdstudio/shares/<id>/note.md
            markloom-shares-202612132130/mdstudio/shares/<id>/meta.json
            markloom-shares-202612132130/mdstudio/shares/<id>/assets/<sha256>.<ext>
       → share link
            https://so2bin.github.io/mdstudio/share.html?id=<id>
       → browser reader on GitHub Pages
```

The reader is hosted as a static page on GitHub Pages because Aliyun FC's default
`fcapp.run` domain always adds `Content-Disposition: attachment`, which would make
HTML links download instead of render. The API remains on FC; the reader calls it
with CORS. No ECS, custom domain, or ICP filing is required.

## Resources

| Resource | Value |
|---|---|
| OSS bucket | `markloom-shares-202612132130` |
| OSS endpoint | `oss-cn-hangzhou.aliyuncs.com` |
| OSS prefix | `mdstudio/shares` |
| FC function | `markloom-share` |
| FC region | `cn-hangzhou` |
| FC runtime | Custom Debian 10 + static Go binary (`bash bootstrap`) |
| FC role | `MarkloomShareRole` |
| FC public API | `https://markloom-share-dgkpoqusdk.cn-hangzhou.fcapp.run` |
| Static reader | `https://so2bin.github.io/mdstudio/share.html?id=<id>` |
| Function min instances | `0` (scale to zero; no idle instance) |
| Function memory | `0.25 GB` |

The function role uses `AliyunOSSFullAccess` for the first deployment. Narrow it
to the bucket/prefix later (PutObject/GetObject/DeleteObject on
`acs:oss:*:*:markloom-shares-202612132130/mdstudio/shares/*`).

## Desktop configuration

MD Studio → Settings → Cloud sharing:

```text
Share endpoint: https://markloom-share-dgkpoqusdk.cn-hangzhou.fcapp.run
Upload token:   see .android-build/share-token.txt (not committed)
```

Then right-click a note in the left sidebar → **Share to cloud…**.

The server-side environment includes:

```text
OSS_REGION=cn-hangzhou
OSS_BUCKET=markloom-shares-202612132130
OSS_PREFIX=markloom/shares
HOST=0.0.0.0
PORT=9000
SHARE_READER_URL=https://so2bin.github.io/mdstudio/share.html
SHARE_UPLOAD_TOKEN=<secret>
TZ=Asia/Shanghai
```

Credentials are **not** stored in the function environment. Function Compute
injects temporary `ALIBABA_CLOUD_ACCESS_KEY_ID`, `ALIBABA_CLOUD_ACCESS_KEY_SECRET`
and `ALIBABA_CLOUD_SECURITY_TOKEN` from `MdStudioShareRole`; the OSS client signs
those STS credentials and sends `x-oss-security-token`.

## Cost profile

- **FC**: Web function, 0 minimum instances, 0.35 vCPU / 0.25 GB; pay per request.
- **OSS**: standard LRS, private; storage and request fees only, no package.
- **GitHub Pages**: free static reader.
- **No ECS, no NAT, no custom domain, no ICP filing.**

Expected personal use is a few yuan per month at most, mostly OSS requests/storage.

## Images

Local images are now uploaded with the Markdown:

- desktop scans Markdown/HTML image refs and calls `read_asset`
- API stores PNG/JPEG/WebP/GIF under `<id>/assets/<sha256>.<ext>`
- Markdown URLs are rewritten to `/api/shares/<id>/assets/...`
- reader prefixes those paths with the FC API base
- limits: 20 images, 6 MB each, 24 MB total; SVG rejected

## Update procedure

1. Build the Go binary and bootstrap zip (see `server-go/README.md`).
2. Upload the zip to the private OSS bucket.
3. FC console → function `markloom-share` → 代码 → 上传代码 → 通过 OSS 上传 →
   select the new object → 保存并部署.
4. Start command: `bash bootstrap`; port `9000`.
5. Run `GET /api/health` and confirm `"ok": true`.

## Current limitations

- FC default domain is not recommended for production; for a permanent setup,
  bind a custom domain or put the reader behind a small proxy.
- The reader still prefers relative API asset URLs and prefixes them in
  `share.js`; keep the static reader's `__SHARE_API_BASE__` in sync if the
  function URL changes.
- The upload token is a shared secret; rotate it in FC env and desktop Settings
  if it leaks.
- Expiry/revocation is enforced by the API; expired objects are removed when
  the function runs its sweep.
