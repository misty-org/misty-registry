import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { bundleAdapter } from "./adapters.ts";
import { pinnedApps } from "./index.ts";
import { MAX_SCRIPT_BYTES, SCRIPTS_ORIGIN } from "./lib.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

export async function scriptFile(path, { local = false } = {}) {
  const file = await bundleAdapter(path, { local });
  const bytes = readFileSync(file);
  if (bytes.length > MAX_SCRIPT_BYTES) throw new Error(`${path} bundles to more than a script Misty adds may be`);
  const hash = sha256(bytes);
  return { url: local ? pathToFileURL(file).href : `${SCRIPTS_ORIGIN}${hash}.js`, sha256: hash, size: bytes.length, file };
}

export async function adapterOf(config, { local = false } = {}) {
  if (config.manifest?.mcp !== "adapter") return {};
  const path = config.manifest.adapter;
  if (typeof path !== "string" || !path.startsWith("misty/")) throw new Error(`${config.id}: an adapter goes under misty/`);
  const folder = config.build ? "builds" : "apps";
  const shared = typeof config.adapter_shared === "string" ? config.adapter_shared : null;
  if (shared !== null && !/^[a-z][a-z0-9-]*$/.test(shared)) throw new Error(`${config.id}: adapter_shared names a file in adapters/`);
  const source = shared ? `adapters/${shared}.js` : `${folder}/${config.id}/adapter.js`;
  if (!existsSync(join(root, source))) throw new Error(`${config.id}: ${source} is missing`);
  const { file, ...script } = await scriptFile(join(root, source), { local });
  return { add_files: [{ path, ...script }], file };
}

export async function withAdapters(apps = pinnedApps()) {
  const problems: string[] = [];
  const scripts = new Map<string, { id: string; file: string }>();
  const current = [];
  for (const { add_files, ...app } of apps) {
    const configPath = join(root, "apps", `${app.id}.json`);
    if (!existsSync(configPath)) {
      current.push(app);
      continue;
    }
    const config = JSON.parse(readFileSync(configPath, "utf8"));
    try {
      const { file, ...adapter } = await adapterOf({ ...config, id: app.id, manifest: app.manifest });
      for (const one of adapter.add_files ?? []) scripts.set(one.sha256, { id: app.id, file });
      current.push({ ...app, ...adapter });
    } catch (error) {
      problems.push(error.message);
      current.push(app);
    }
  }
  return { apps: current, scripts, problems };
}

export async function currentApps() {
  const { apps, problems } = await withAdapters();
  if (problems.length) throw new Error(problems.join("\n"));
  return apps;
}
