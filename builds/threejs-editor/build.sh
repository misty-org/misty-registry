set -euo pipefail
cp LICENSE "$OUT/LICENSE"
mkdir -p "$OUT/examples" "$OUT/files"
cp -R build "$OUT/build"
cp -R editor "$OUT/editor"
cp -R examples/jsm "$OUT/examples/jsm"
cp files/favicon.ico files/favicon_white.ico "$OUT/files/"
node --input-type=module - <<'VENDOR'
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const out = process.env.OUT;
const files = [
  ["https://cdn.jsdelivr.net/npm/three-gpu-pathtracer@0.0.23/build/index.module.js", "ab9d976a596107b04ae4010be0e7e4fb3147b84dfee8536c7db9b7e69189548c", "three-gpu-pathtracer.js"],
  ["https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.7.4/build/index.module.js", "56c4511480fcd0e3c3125a473ffdbf6f5e2a8d0d6ab23a869260c124cec62814", "three-mesh-bvh.js"],
  ["https://cdn.jsdelivr.net/gh/google/draco@1.5.7/javascript/draco_encoder.js", "ce9e4e70adfdcfbff8a46d557efe96ea38ec085274a97eedd869da8ee07b47d8", "draco_encoder.js"],
];
mkdirSync(`${out}/vendor`, { recursive: true });
const page = `${out}/editor/index.html`;
let html = readFileSync(page, "utf8");
for (const [url, sha256, name] of files) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const got = createHash("sha256").update(bytes).digest("hex");
  if (got !== sha256) throw new Error(`${url} has sha256 ${got}, not ${sha256}`);
  writeFileSync(`${out}/vendor/${name}`, bytes);
  if (!html.includes(url)) throw new Error(`editor/index.html no longer loads ${url}`);
  html = html.split(url).join(`../vendor/${name}`);
}
writeFileSync(page, html);
VENDOR
