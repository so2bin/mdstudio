import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export const SERVER_ROOT = path.resolve(here, "..");
export const REPO_ROOT = path.resolve(SERVER_ROOT, "..");
export const DEFAULT_UI_DIR = path.resolve(REPO_ROOT, "app", "ui");

export const SHARE_VERSION = "1.0.0";
export const RENDERER_VERSION = "mdstudio-share/1";

const ALLOWED_TTLS = [3600, 86400, 604800];
const MAX_TTL = 30 * 24 * 3600;

const int = (value, fallback) => {
  const n = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(n) ? n : fallback;
};

const stripSlash = (value) => String(value || "").replace(/\/+$/, "");

/**
 * Resolve runtime configuration from environment variables. Paths are kept
 * absolute so the process can be started from any working directory.
 */
export function loadConfig(env = process.env) {
  const port = int(env.PORT || env.SHARE_PORT, 8790);
  const host = env.HOST || env.SHARE_HOST || "127.0.0.1";

  const oss = {
    region: env.OSS_REGION || "",
    bucket: env.OSS_BUCKET || "",
    endpoint: env.OSS_ENDPOINT || "",
    accessKeyId: env.OSS_ACCESS_KEY_ID || env.ALIBABA_CLOUD_ACCESS_KEY_ID || "",
    accessKeySecret: env.OSS_ACCESS_KEY_SECRET || env.ALIBABA_CLOUD_ACCESS_KEY_SECRET || "",
    securityToken: env.OSS_SECURITY_TOKEN || env.ALIBABA_CLOUD_SECURITY_TOKEN || "",
    prefix: String(env.OSS_PREFIX || "mdstudio/shares").replace(/^\/+|\/+$/g, ""),
  };

  const ossMissing = [];
  if (!oss.bucket) ossMissing.push("OSS_BUCKET");
  if (!oss.endpoint && !oss.region) ossMissing.push("OSS_REGION or OSS_ENDPOINT");
  if (!oss.accessKeyId) ossMissing.push("OSS_ACCESS_KEY_ID");
  if (!oss.accessKeySecret) ossMissing.push("OSS_ACCESS_KEY_SECRET");

  const requestedDriver = String(env.SHARE_STORAGE || "").toLowerCase();
  const driver = requestedDriver || (ossMissing.length === 0 ? "oss" : "local");

  if (driver === "oss" && ossMissing.length) {
    throw new Error(
      `SHARE_STORAGE=oss needs ${ossMissing.join(", ")}. ` +
        "Set the OSS_* variables or use SHARE_STORAGE=local for development.",
    );
  }
  if (!["oss", "local"].includes(driver)) {
    throw new Error(`Unknown SHARE_STORAGE "${driver}" (expected "oss" or "local")`);
  }

  const requestedDefault = int(env.SHARE_DEFAULT_TTL, 86400);
  const config = {
    port,
    host,
    baseUrl: stripSlash(env.SHARE_BASE_URL),
    readerUrl: stripSlash(env.SHARE_READER_URL),
    driver,
    oss,
    dataDir: path.resolve(env.SHARE_DATA_DIR || path.join(SERVER_ROOT, "data")),
    uiDir: path.resolve(env.SHARE_UI_DIR || DEFAULT_UI_DIR),
    publicDir: path.join(SERVER_ROOT, "public"),
    maxMarkdownBytes: int(env.SHARE_MAX_BYTES, 1_000_000),
    uploadToken: env.SHARE_UPLOAD_TOKEN || "",
    trustProxy: env.SHARE_TRUST_PROXY === "1",
    rateLimitPerHour: Math.max(1, int(env.SHARE_RATE_LIMIT, 40)),
    allowedTtls: ALLOWED_TTLS,
    defaultTtl: ALLOWED_TTLS.includes(requestedDefault) ? requestedDefault : 86400,
    maxTtl: MAX_TTL,
    cleanupIntervalMs: Math.max(60_000, int(env.SHARE_CLEANUP_INTERVAL, 3600_000)),
    quiet: env.SHARE_QUIET === "1",
    brandName: "MD Studio",
    repoUrl: "https://github.com/so2bin/mdstudio",
    version: SHARE_VERSION,
    rendererVersion: RENDERER_VERSION,
  };
  return config;
}
