# Aliyun FC + OSS sharing deployment

Status: **deployed for personal testing**  
Region: `cn-hangzhou` (华东1 杭州)  
Date: 2026-12-12

## Architecture

```text
MD Studio desktop
  └─ right-click note → Share to cloud
       → POST https://mdstudio-share-fgjgfevutb.cn-hangzhou.fcapp.run/api/shares
       → Function Compute (Node.js 22, Web function)
       → private Aliyun OSS bucket
            mdstudio-shares-20261212/mdstudio/shares/<id>/note.md
            mdstudio-shares-20261212/mdstudio/shares/<id>/meta.json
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
| OSS bucket | `mdstudio-shares-20261212` |
| OSS endpoint | `oss-cn-hangzhou.aliyuncs.com` |
| OSS prefix | `mdstudio/shares` |
| FC function | `mdstudio-share` |
| FC region | `cn-hangzhou` |
| FC runtime | Node.js 22 (custom Debian 12) |
| FC role | `MdStudioShareRole` |
| FC public API | `https://mdstudio-share-fgjgfevutb.cn-hangzhou.fcapp.run` |
| Static reader | `https://so2bin.github.io/mdstudio/share.html?id=<id>` |
| Function min instances | `0` (scale to zero; no idle instance) |

The function role uses `AliyunOSSFullAccess` for the first deployment. Narrow it
to the bucket/prefix later (PutObject/GetObject/DeleteObject on
`acs:oss:*:*:mdstudio-shares-20261212/mdstudio/shares/*`).

## Desktop configuration

MD Studio → Settings → Cloud sharing:

```text
Share endpoint: https://mdstudio-share-fgjgfevutb.cn-hangzhou.fcapp.run
Upload token:   see .android-build/share-token.txt (not committed)
```

Then right-click a note in the left sidebar → **Share to cloud…**.

The server-side environment includes:

```text
SHARE_STORAGE=oss
OSS_REGION=cn-hangzhou
OSS_BUCKET=mdstudio-shares-20261212
OSS_PREFIX=mdstudio/shares
HOST=0.0.0.0
PORT=9000
SHARE_READER_URL=https://so2bin.github.io/mdstudio/share.html
SHARE_UPLOAD_TOKEN=<secret>
SHARE_TRUST_PROXY=1
TZ=Asia/Shanghai
```

Credentials are **not** stored in the function environment. Function Compute
injects temporary `ALIBABA_CLOUD_ACCESS_KEY_ID`, `ALIBABA_CLOUD_ACCESS_KEY_SECRET`
and `ALIBABA_CLOUD_SECURITY_TOKEN` from `MdStudioShareRole`; the OSS client signs
those STS credentials and sends `x-oss-security-token`.

## Cost profile

- **FC**: Web function, 0 minimum instances, 0.35 vCPU / 0.5 GB; pay per request.
- **OSS**: standard LRS, private; storage and request fees only, no package.
- **GitHub Pages**: free static reader.
- **No ECS, no NAT, no custom domain, no ICP filing.**

Expected personal use is a few yuan per month at most, mostly OSS requests/storage.

## Update procedure

1. Build a new code zip containing `server/` + `app/ui/` (same layout as the
   current deployment).
2. Upload it to the private OSS bucket.
3. FC console → function `mdstudio-share` → 代码 → 上传代码 → 通过 OSS 上传 →
   select the new object → 保存并部署.
4. Run `GET /api/health` and confirm `"ok": true`.

## Current limitations

- Images are still not uploaded; local image references show the existing
  "Image not included in this share" placeholder.
- FC default domain is not recommended for production; for a permanent setup,
  bind a custom domain or put the reader behind a small proxy.
- The upload token is a shared secret; rotate it in FC env and desktop Settings
  if it leaks.
- Expiry/revocation is enforced by the API; expired objects are removed when
  the function runs its sweep.
