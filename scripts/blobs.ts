// The registry's one content-addressed store: every picture Misty fetches besides the index (an app's pictures, an MCP
// server maker's face) is a blob named by the sha256 of its exact bytes, served at registry.mistysys.com/blobs/<sha256>,
// uploaded once and never replaced. Blobs are made in work/blobs/ (gitignored), each with a `<sha256>.type` beside it
// naming its content type, and ship_blobs.ts uploads what the bucket lacks.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BLOBS_ORIGIN } from "./lib.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const BLOBS = join(root, "work", "blobs");
export const BLOB_NAME = /^[0-9a-f]{64}$/;

export type Blob = { url: string; sha256: string; size: number };

export const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
export const blobUrl = (hash: string) => `${BLOBS_ORIGIN}${hash}`;

/** Keeps `bytes` as a blob in work/blobs/ with its content type, and says where Misty will find it. */
export function put(bytes: Uint8Array, type: string): Blob {
  const hash = sha256(bytes);
  mkdirSync(BLOBS, { recursive: true });
  const file = join(BLOBS, hash);
  if (!existsSync(file)) {
    writeFileSync(`${file}.part`, bytes);
    renameSync(`${file}.part`, file);
  }
  writeFileSync(`${file}.type`, `${type}\n`);
  return { url: blobUrl(hash), sha256: hash, size: bytes.length };
}

/** The blobs made here, by name, and the content type each was put with. */
export function localBlobs() {
  if (!existsSync(BLOBS)) return new Map<string, string>();
  const found = new Map<string, string>();
  for (const name of readdirSync(BLOBS).filter((one) => BLOB_NAME.test(one)).sort()) {
    const type = existsSync(join(BLOBS, `${name}.type`)) ? readFileSync(join(BLOBS, `${name}.type`), "utf8").trim() : "";
    found.set(name, type || "application/octet-stream");
  }
  return found;
}
