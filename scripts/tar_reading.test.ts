import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { BLOB_NAME, blobUrl, gzip, sha256, tar, tarEntries, tarGz } from "./blobs.ts";
import { BLOBS_ORIGIN, isBlobUrl } from "./lib.ts";

function block(name: string, size: number, type: string, { link = "", base256 = false, mode = 0o644 } = {}) {
  const header = Buffer.alloc(512);
  header.write(name, 0, 100, "utf8");
  header.write(`${mode.toString(8).padStart(7, "0")}\0`, 100, 8, "ascii");
  if (base256) {
    header[124] = 0x80;
    header.writeUIntBE(size, 136 - 6, 6);
  } else header.write(`${size.toString(8).padStart(11, "0")}\0`, 124, 12, "ascii");
  header.write(type, 156, 1, "ascii");
  header.write(link, 157, 100, "utf8");
  return header;
}

const body = (data: Buffer) => Buffer.concat([data, Buffer.alloc((512 - (data.length % 512)) % 512)]);

async function readAll(chunks: Buffer[], keep = true) {
  const found: { path: string; kind: string; size: number; link: string; data?: string }[] = [];
  for await (const entry of tarEntries((async function* () { yield* chunks; })())) {
    const one = { path: entry.path, kind: entry.kind, size: entry.size, link: entry.link };
    found.push(keep && entry.kind === "file" ? { ...one, data: (await entry.read()).toString() } : one);
  }
  return found;
}

test("a blob is named by the sha256 of its exact bytes and served from the registry", () => {
  const bytes = Buffer.from("hello");
  const hash = sha256(bytes);
  assert.equal(hash, createHash("sha256").update(bytes).digest("hex"));
  assert.match(hash, BLOB_NAME);
  assert.equal(blobUrl(hash), `${BLOBS_ORIGIN}${hash}`);
  assert.equal(isBlobUrl(blobUrl(hash)), true);
  assert.notEqual(sha256(Buffer.from("hello!")), hash);
});

test("the same bytes always gzip to the same blob, which gunzips back to them", async () => {
  const bytes = Buffer.from("x".repeat(10000));
  const one = await gzip(bytes);
  assert.deepEqual(one, await gzip(Buffer.from(bytes)));
  assert.deepEqual(gunzipSync(one), bytes);
  assert.equal(sha256(one), sha256(await gzip(bytes)));
  assert.deepEqual(gunzipSync(await gzip(new Uint8Array())), Buffer.alloc(0));
});

test("a bundle refuses a path given twice", () => {
  assert.throws(() => tar([{ path: "a", data: Buffer.from("1") }, { path: "a", data: Buffer.from("2") }]), /a is in the archive twice/);
});

test("a path too long for ustar's prefix is kept whole in a pax record", async () => {
  const path = `${"x".repeat(120)}/${"y".repeat(120)}.md`;
  const found = await readAll([gunzipSync(await tarGz([{ path, data: Buffer.from("deep") }]))]);
  assert.deepEqual(found, [{ path, kind: "file", size: 4, link: "", data: "deep" }]);
});

test("GNU long names and links, directories and links are read as such", async () => {
  const longName = `${"n".repeat(150)}.txt`;
  const longLink = `${"l".repeat(150)}.txt`;
  const archive = Buffer.concat([
    block("dir/", 0, "5", { mode: 0o755 }),
    block("././@LongLink", longName.length + 1, "L"), body(Buffer.from(`${longName}\0`)),
    block("short", 3, "0"), body(Buffer.from("abc")),
    block("././@LongLink", longLink.length, "K"), body(Buffer.from(longLink)),
    block("link", 0, "2"),
    block("hard", 0, "1", { link: "short" }),
    block("fifo", 0, "6"),
    block("contig", 2, "7"), body(Buffer.from("hi")),
    block("big", 5, "0", { base256: true }), body(Buffer.from("12345")),
    Buffer.alloc(1024),
  ]);
  const found = await readAll([archive.subarray(0, 700), archive.subarray(700, 1500), archive.subarray(1500)]);
  assert.deepEqual(found, [
    { path: "dir/", kind: "directory", size: 0, link: "" },
    { path: longName, kind: "file", size: 3, link: "", data: "abc" },
    { path: "link", kind: "link", size: 0, link: longLink },
    { path: "hard", kind: "link", size: 0, link: "short" },
    { path: "fifo", kind: "other", size: 0, link: "" },
    { path: "contig", kind: "file", size: 2, link: "", data: "hi" },
    { path: "big", kind: "file", size: 5, link: "", data: "12345" },
  ]);
});

test("a pax size and global header are applied, and entries left unread are skipped", async () => {
  const pax = (key: string, value: string) => {
    const record = ` ${key}=${value}\n`;
    let length = record.length + 2;
    if (`${length}${record}`.length !== length) length += 1;
    return Buffer.from(`${length}${record}`);
  };
  const records = Buffer.concat([pax("path", "renamed.txt"), pax("size", "4"), pax("linkpath", "elsewhere")]);
  const archive = Buffer.concat([
    block("global", 0, "g"),
    block("PaxHeader", records.length, "x"), body(records),
    block("ignored", 4, "0"), body(Buffer.from("data")),
    block("skipped", 1000, "0"), body(Buffer.alloc(1000, 1)),
    block("last", 1, "0"), body(Buffer.from("z")),
  ]);
  const found = await readAll([archive], true);
  assert.deepEqual(found.map((one) => [one.path, one.size, one.link]), [["renamed.txt", 4, "elsewhere"], ["skipped", 1000, ""], ["last", 1, ""]]);
  const paths: string[] = [];
  for await (const entry of tarEntries((async function* () { yield archive; })())) paths.push(entry.path);
  assert.deepEqual(paths, ["renamed.txt", "skipped", "last"]);
});

test("an entry is read once, and an archive cut short says where it ends", async () => {
  const whole = Buffer.concat([block("a", 3, "0"), body(Buffer.from("abc"))]);
  for await (const entry of tarEntries((async function* () { yield whole; })())) {
    await entry.read();
    await assert.rejects(entry.read(), /a was read already/);
  }
  const cut = Buffer.concat([block("a", 600, "0"), Buffer.alloc(100)]);
  await assert.rejects(async () => {
    for await (const entry of tarEntries((async function* () { yield cut; })())) await entry.read();
  }, /the archive ends inside a file/);
  await assert.rejects(async () => {
    for await (const entry of tarEntries((async function* () { yield cut; })())) void entry;
  }, /the archive ends inside a file/);
  const header = Buffer.concat([block("PaxHeader", 600, "x"), Buffer.alloc(10)]);
  await assert.rejects(async () => {
    for await (const entry of tarEntries((async function* () { yield header; })())) void entry;
  }, /the archive ends inside a header/);
  assert.deepEqual(await readAll([Buffer.alloc(100)]), []);
});
