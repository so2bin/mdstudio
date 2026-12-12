import crypto from "node:crypto";
import https from "node:https";

export class OssError extends Error {
  constructor(message, { status = 0, code = "" } = {}) {
    super(message);
    this.name = "OssError";
    this.status = status;
    this.code = code;
  }
}

const normalizeEndpoint = (endpoint) =>
  String(endpoint || "").replace(/^https?:\/\//i, "").replace(/\/+$/, "");

const encodeKey = (key) => key.split("/").map((part) => encodeURIComponent(part)).join("/");

export const canonicalizedResource = (bucket, key) => `/${bucket}/${key}`;

/**
 * Aliyun OSS "V1" signature string: verb, Content-MD5, Content-Type, Date and
 * the canonicalized resource, joined with newlines.
 */
const canonicalizedOssHeaders = (headers = {}) =>
  Object.keys(headers)
    .filter((name) => name.toLowerCase().startsWith("x-oss-"))
    .map((name) => name.toLowerCase())
    .sort()
    .map((name) => `${name}:${headers[name]}\n`)
    .join("");

export function stringToSign({ method, contentMd5 = "", contentType = "", date, bucket, key, headers = {} }) {
  return [
    method.toUpperCase(),
    contentMd5,
    contentType,
    date,
    canonicalizedOssHeaders(headers) + canonicalizedResource(bucket, key),
  ].join("\n");
}

export function authorizationHeader(options) {
  const signature = crypto
    .createHmac("sha1", options.accessKeySecret)
    .update(stringToSign(options), "utf8")
    .digest("base64");
  return `OSS ${options.accessKeyId}:${signature}`;
}

const parseOssError = (status, text) => {
  const code = /<Code>([^<]*)<\/Code>/.exec(text)?.[1] || "";
  const message = /<Message>([^<]*)<\/Message>/.exec(text)?.[1] || "";
  return new OssError(message || `OSS request failed with HTTP ${status}`, { status, code });
};

export function createOssClient(options) {
  const { bucket, accessKeyId, accessKeySecret, securityToken, prefix } = options;
  const endpoint = normalizeEndpoint(
    options.endpoint || (options.region ? `oss-${options.region}.aliyuncs.com` : ""),
  );
  if (!endpoint) throw new Error("OSS endpoint or region is required");
  const host = `${bucket}.${endpoint}`;

  const request = (method, key, { body = null, contentType = "", timeout = 20000 } = {}) =>
    new Promise((resolve, reject) => {
      const date = new Date().toUTCString();
      const payload = body ? Buffer.from(body) : null;
      const headers = {
        Host: host,
        Date: date,
        Authorization: authorizationHeader({
          method,
          contentType: payload ? contentType : "",
          date,
          bucket,
          key,
          headers: securityToken ? { "x-oss-security-token": securityToken } : {},
          accessKeyId,
          accessKeySecret,
        }),
      };
      if (securityToken) headers["x-oss-security-token"] = securityToken;
      if (payload) {
        headers["Content-Type"] = contentType;
        headers["Content-Length"] = String(payload.length);
      }

      const req = https.request(
        {
          hostname: host,
          port: 443,
          method,
          path: `/${encodeKey(key)}`,
          headers,
          timeout,
        },
        (res) => {
          const chunks = [];
          let size = 0;
          res.on("data", (chunk) => {
            size += chunk.length;
            if (size > 20 * 1024 * 1024) {
              req.destroy(new OssError("OSS response was unexpectedly large"));
              return;
            }
            chunks.push(chunk);
          });
          res.on("end", () => {
            const text = Buffer.concat(chunks).toString("utf8");
            const status = res.statusCode || 0;
            if (status >= 200 && status < 300) {
              resolve({ status, body: Buffer.concat(chunks), contentType: res.headers["content-type"] || "" });
            } else {
              reject(parseOssError(status, text));
            }
          });
        },
      );
      req.on("timeout", () => req.destroy(new OssError("OSS request timed out")));
      req.on("error", reject);
      if (payload) req.write(payload);
      req.end();
    });

  const objectKey = (name) => (prefix ? `${prefix}/${name}` : name);

  return {
    bucket,
    endpoint,
    async putObject(key, body, contentType) {
      await request("PUT", key, { body, contentType });
    },
    async getObject(key) {
      try {
        const result = await request("GET", key);
        return { body: result.body, contentType: result.contentType };
      } catch (err) {
        if (err instanceof OssError && err.status === 404) return null;
        throw err;
      }
    },
    async deleteObject(key) {
      try {
        await request("DELETE", key);
      } catch (err) {
        if (err instanceof OssError && err.status === 404) return;
        throw err;
      }
    },
    async probe() {
      // A 404 proves the credentials and bucket path are valid; 403 does not.
      try {
        await request("GET", objectKey(".mdstudio-probe"), { timeout: 8000 });
        return { ok: true, detail: `${host}/${prefix}` };
      } catch (err) {
        if (err instanceof OssError && err.status === 404) {
          return { ok: true, detail: `${host}/${prefix}` };
        }
        return { ok: false, detail: err.message };
      }
    },
    objectKey,
  };
}
