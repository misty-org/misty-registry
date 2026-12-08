import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { BLOB_NAME, blobUrl, sha256 } from "./blobs.ts";
import { BLOBS_ORIGIN, isBlobUrl } from "./lib.ts";

test("a blob is named by the sha256 of its exact bytes and served from the registry", () => {
  const bytes = Buffer.from("hello");
  const hash = sha256(bytes);
  assert.equal(hash, createHash("sha256").update(bytes).digest("hex"));
  assert.match(hash, BLOB_NAME);
  assert.equal(blobUrl(hash), `${BLOBS_ORIGIN}${hash}`);
  assert.equal(isBlobUrl(blobUrl(hash)), true);
  assert.notEqual(sha256(Buffer.from("hello!")), hash);
});
