import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** 128-bit URL-safe share identifier. */
export const newShareId = () => randomBytes(16).toString("base64url");

/** Secret returned once to the uploader; required to revoke the share. */
export const newDeleteToken = () => randomBytes(24).toString("base64url");

export const isShareId = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(id);

export const hashToken = (token) =>
  createHash("sha256").update(String(token || "")).digest("hex");

export function tokenMatches(token, expectedHash) {
  if (!token || !expectedHash) return false;
  const actual = Buffer.from(hashToken(token), "hex");
  const expected = Buffer.from(String(expectedHash), "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export const sha256 = (value) => createHash("sha256").update(value).digest("hex");
