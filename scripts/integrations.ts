import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sdkAt } from "./build_apps.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "work", "files");
const SDK_PIN = join(root, "integrations", "sdk.json");
const LOCAL_SDK = join(root, "..", "misty-sdk", "packages", "sdk");
const COMMIT = /^[0-9a-f]{40}$/;
const CREDITS: [string, string][] = [
  ["/node_modules/yjs/", "yjs"],
  ["/node_modules/y-protocols/", "y-protocols"],
  ["/node_modules/lib0/", "lib0"],
];

export function pinnedSdk(): string {
  const commit = JSON.parse(readFileSync(SDK_PIN, "utf8")).commit;
  if (typeof commit !== "string" || !COMMIT.test(commit)) throw new Error("integrations/sdk.json must name the full misty-sdk commit integrations bundle with");
  return commit;
}

function sdkFolder(local: boolean): string {
  if (local && existsSync(join(LOCAL_SDK, "package.json"))) return LOCAL_SDK;
  return sdkAt(pinnedSdk());
}

function sources(sdk: string): Map<string, string> {
  const manifest = JSON.parse(readFileSync(join(sdk, "package.json"), "utf8"));
  const found = new Map<string, string>();
  for (const [subpath, target] of Object.entries<any>(manifest.exports ?? {})) {
    const built = typeof target === "object" ? target?.default : null;
    if (typeof built !== "string" || !built.startsWith("./dist/") || !built.endsWith(".js")) continue;
    found.set(`@misty/sdk${subpath.slice(1)}`, join(sdk, "src", built.slice("./dist/".length).replace(/\.js$/, ".ts")));
  }
  return found;
}

const bundled = new Map<string, Promise<string>>();

export function bundleIntegration(path: string, { local = false }: { local?: boolean } = {}): Promise<string> {
  const sdk = sdkFolder(local);
  const key = `${sdk}\n${path}`;
  const done = bundled.get(key);
  if (done) return done;
  const made = bundle(sdk, path);
  bundled.set(key, made);
  return made;
}

async function bundle(sdk: string, path: string): Promise<string> {
  const esbuild = createRequire(join(sdk, "package.json"))("esbuild");
  const { version } = JSON.parse(readFileSync(join(sdk, "package.json"), "utf8"));
  const entries = sources(sdk);
  const result = await esbuild.build({
    entryPoints: [path],
    absWorkingDir: root,
    bundle: true,
    write: false,
    metafile: true,
    format: "iife",
    platform: "browser",
    target: "es2022",
    minify: true,
    charset: "utf8",
    legalComments: "eof",
    nodePaths: [join(sdk, "..", "..", "node_modules"), join(sdk, "node_modules")],
    plugins: [
      {
        name: "misty-sdk",
        setup(build) {
          build.onResolve({ filter: /^@misty\/sdk(\/.*)?$/ }, (args) => {
            const file = entries.get(args.path);
            return file ? { path: file } : { errors: [{ text: `@misty/sdk offers no ${args.path}` }] };
          });
        },
      },
    ],
  });
  const inputs = Object.keys(result.metafile.inputs).map((input) => `/${input}`);
  const credited = CREDITS.filter(([folder]) => inputs.some((input) => input.includes(folder))).map(([, name]) => name);
  const credit = credited.length
    ? ` Bundles ${credited.length === 1 ? credited[0] : `${credited.slice(0, -1).join(", ")} and ${credited.at(-1)}`}, MIT, Copyright (c) Kevin Jahns.`
    : "";
  const bytes = Buffer.concat([
    Buffer.from(`/*! @misty/sdk ${version}, MIT.${credit} */\n`),
    Buffer.from(result.outputFiles[0].contents),
  ]);
  const name = `${createHash("sha256").update(bytes).digest("hex")}.js`;
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, name), bytes);
  return join(out, name);
}
