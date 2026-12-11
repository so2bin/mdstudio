import { test } from "node:test";
import assert from "node:assert/strict";
import { authorizationHeader, canonicalizedResource, stringToSign } from "../src/oss.mjs";

const base = {
  bucket: "oss-example",
  key: "mdstudio/shares/abc/note.md",
  date: "Thu, 17 Nov 2005 18:49:58 GMT",
  method: "PUT",
  contentType: "text/markdown; charset=utf-8",
  accessKeyId: "test-key",
  accessKeySecret: "secret",
};

test("canonicalized resource keeps the bucket and unescaped key", () => {
  assert.equal(canonicalizedResource("oss-example", "a/b c.md"), "/oss-example/a/b c.md");
});

test("stringToSign follows the OSS V1 layout", () => {
  assert.equal(
    stringToSign(base),
    [
      "PUT",
      "",
      "text/markdown; charset=utf-8",
      "Thu, 17 Nov 2005 18:49:58 GMT",
      "/oss-example/mdstudio/shares/abc/note.md",
    ].join("\n"),
  );
});

test("authorization header is stable for a fixed request", () => {
  // Regression vector: recomputed from the documented V1 algorithm.
  assert.equal(authorizationHeader(base), "OSS test-key:UoDxUcdVutZgqKeAtdQgntwz7mQ=");
});

test("GET requests sign empty content headers", () => {
  const get = { ...base, method: "GET", contentType: "" };
  assert.equal(stringToSign(get).split("\n")[2], "");
});
