#!/usr/bin/env node
/**
 * Round-trip check for the configured Aliyun OSS bucket:
 * PUT a probe object, read it back, delete it.
 *
 *   OSS_REGION=oss-cn-hangzhou \
 *   OSS_BUCKET=my-bucket \
 *   OSS_ACCESS_KEY_ID=... OSS_ACCESS_KEY_SECRET=... \
 *   node scripts/oss-check.mjs
 */
import { loadConfig } from "../src/config.mjs";
import { createOssClient } from "../src/oss.mjs";

let config;
try {
  config = loadConfig({ ...process.env, SHARE_STORAGE: "oss" });
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const client = createOssClient(config.oss);
const key = client.objectKey(`.probe/${Date.now()}.txt`);
const body = `mdstudio share probe ${new Date().toISOString()}`;

try {
  await client.putObject(key, body, "text/plain; charset=utf-8");
  const object = await client.getObject(key);
  if (!object || object.body.toString("utf8") !== body) {
    throw new Error("the object read back did not match what was written");
  }
  await client.deleteObject(key);
  console.log(`OSS ok · ${client.bucket} · ${client.endpoint}`);
} catch (err) {
  console.error(`OSS check failed: ${err.message}`);
  process.exit(1);
}
