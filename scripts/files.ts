import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { bundleAdapter } from "./adapters.ts";
import { MAX_SCRIPT_BYTES, SCRIPTS_ORIGIN } from "./lib.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

export async function scriptFile(path, { local = false } = {}) {
  const file = await bundleAdapter(path, { local });
  const bytes = readFileSync(file);
  if (bytes.length > MAX_SCRIPT_BYTES) throw new Error(`${path} bundles to more than a script Misty adds may be`);
  const hash = sha256(bytes);
  return { url: local ? pathToFileURL(file).href : `${SCRIPTS_ORIGIN}${hash}.js`, sha256: hash, size: bytes.length };
}

export function adapterSources() {
  const scripts = (folder) =>
    existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith(".js")).map((name) => join(folder, name)) : [];
  const found = scripts(join(root, "adapters"));
  for (const kind of ["apps", "builds"]) {
    const folder = join(root, kind);
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.isDirectory()) found.push(...scripts(join(folder, entry.name)));
    }
  }
  return found;
}

export async function scriptSources() {
  const found = new Map();
  for (const path of adapterSources()) {
    const file = await bundleAdapter(path);
    found.set(sha256(readFileSync(file)), file);
  }
  return found;
}

export function referencedScripts(apps) {
  const files = [];
  for (const app of apps) {
    for (const file of app.add_files ?? []) files.push({ id: app.id, ...file });
    if (app.adapter) files.push({ id: app.id, ...app.adapter });
  }
  return files;
}
