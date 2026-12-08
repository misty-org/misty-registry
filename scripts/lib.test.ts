import assert from "node:assert/strict";
import test from "node:test";
import { entryProblems, mirrorName } from "./lib.ts";

const good = {
  id: "photocraft", name: "PhotoCraft", description: "Open-source image editor", maker: "storytold",
  upstream: "storytold/photocraft", license: "MIT OR Apache-2.0", version: "0.23.1", tag: "v0.23.1",
  source: "https://github.com/storytold/photocraft/releases/download/v0.23.1/photocraft-web-0.23.1.zip",
  url: `https://registry.mistysys.com/apps/${mirrorName("photocraft", "0.23.1", "a".repeat(64))}`,
  sha256: "a".repeat(64), size: 16064050,
  logo: "https://raw.githubusercontent.com/storytold/photocraft/v0.23.1/assets/icon.png",
  permissions: ["files"],
  manifest: { name: "PhotoCraft", logo: "logo.png", entry: "index.html", category: "image", permissions: ["files"], own_origin: true },
  add_copies: [{ from: "snippets", to: "app/snippets" }], strip_top: true,
};

test("a complete entry has no problems", () => assert.deepEqual(entryProblems(good), []));

test("an entry that could not be trusted is refused", () => {
  for (const bad of [
    { ...good, id: "Photo Craft" },
    { ...good, license: "Proprietary" },
    { ...good, version: "../x" },
    { ...good, url: "http://registry.mistysys.com/apps/photocraft-0.23.1-aaaaaaaaaaaa.zip" },
    // A bundle served from anywhere but the registry's own address, or a mirror of anything but the maker's release.
    { ...good, url: good.source },
    { ...good, url: "https://registry.mistysys.com/apps/photocraft-0.23.1-bbbbbbbbbbbb.zip" },
    { ...good, source: "https://github.com/misty-org/misty-apps/releases/download/v1/a.zip" },
    { ...good, sha256: "ABC" },
    { ...good, size: 0 },
    { ...good, logo: "https://example.com/icon.png" },
    { ...good, manifest: { ...good.manifest, permissions: ["root"] } },
    { ...good, manifest: { ...good.manifest, id: "other" } },
    { ...good, manifest: { ...good.manifest, entry: "../index.html" } },
    { ...good, add_copies: [{ from: "../x", to: "y" }] },
    { ...good, strip_top: "yes" },
    { ...good, maker: "" },
  ]) assert.notDeepEqual(entryProblems(bad), [], JSON.stringify(bad).slice(0, 120));
});

import { readFileSync } from "node:fs";
import { engineProblems } from "./lib.ts";

test("an engine entry says only how it installs", () => {
  const claude = { id: "claude", name: "Claude Code", install: { route: "maker-build", npm: "@anthropic-ai/claude-code" } };
  assert.deepEqual(engineProblems(claude), []);
  assert.notDeepEqual(engineProblems({ ...claude, models: ["opus"] }), []);
  assert.notDeepEqual(engineProblems({ ...claude, install: { route: "npm" } }), []);
});

import { mcpProblems } from "./lib.ts";

test("an MCP server is reached at an address, run from a package, or both", () => {
  const hosted = JSON.parse(readFileSync(new URL("../mcps/notion.json", import.meta.url), "utf8"));
  assert.deepEqual(mcpProblems(hosted), []);
  const local = {
    id: "example", name: "Example", description: "Example tools", maker: "example", category: "development",
    package: { type: "npm", identifier: "@example/mcp", version: "1.2.3" }, env: [{ name: "EXAMPLE_KEY", secret: true, required: true }],
    registry: { name: "io.github.example/mcp" },
  };
  assert.deepEqual(mcpProblems(local), []);
  for (const bad of [
    { ...hosted, remote: undefined },
    { ...hosted, remote: { url: "http://mcp.notion.com/mcp" } },
    { ...local, package: { ...local.package, type: "apt" } },
    { ...local, env: [{ name: "1BAD", secret: true, required: true }] },
    { ...hosted, license: "MIT" },
  ]) assert.notDeepEqual(mcpProblems(bad), [], JSON.stringify(bad).slice(0, 100));
});

import { BLOBS_ORIGIN, makerLogin } from "./lib.ts";

test("what the blob step adds to the index is a blob on the registry, named by its checksum", () => {
  const hash = "b".repeat(64);
  const blob = { url: `${BLOBS_ORIGIN}${hash}`, sha256: hash, size: 1024 };
  const server = { id: "x-y", name: "X", description: "X", maker: "x", category: "general", remote: { url: "https://x.example/mcp" } };
  assert.deepEqual(mcpProblems({ ...server, avatar: blob.url }), []);
  assert.notDeepEqual(mcpProblems({ ...server, avatar: "https://github.com/anthropics.png" }), []);
  assert.notDeepEqual(mcpProblems({ ...server, bundle: blob }), []);
  const mirrored = { ...good, logo: blob.url, logo_source: good.logo, screenshots: [blob.url], screenshots_source: [`https://raw.githubusercontent.com/${good.upstream}/v1/shot.png`] };
  assert.deepEqual(entryProblems(mirrored), []);
  assert.notDeepEqual(entryProblems({ ...mirrored, logo_source: "https://example.com/icon.png" }), []);
  assert.notDeepEqual(entryProblems({ ...mirrored, logo: "https://example.com/icon.png" }), []);
  assert.notDeepEqual(entryProblems({ ...mirrored, screenshots: ["https://example.com/shot.png"] }), []);
  assert.equal(makerLogin({ registry: { name: "io.github.ChromeDevTools/chrome-devtools-mcp" } }), "chromedevtools");
  assert.equal(makerLogin({ registry: { name: "com.example/mcp" } }), null);
});

test("an MCP package starts with the arguments its maker listed, or is passed over when Misty can't fill them", async () => {
  const { argsOf } = await import("./add_mcp.ts");
  assert.deepEqual(argsOf({ packageArguments: [{ type: "positional", value: "server" }, { type: "positional", value: "start" }] }), ["server", "start"]);
  assert.deepEqual(argsOf({ packageArguments: [{ type: "named", name: "--start", isRequired: true }] }), ["--start"]);
  assert.deepEqual(argsOf({ packageArguments: [{ type: "named", name: "--port", default: "3000" }, { type: "named", name: "--debug" }] }), ["--port", "3000"]);
  assert.deepEqual(argsOf({ runtimeArguments: [{ type: "positional", value: "mcp" }] }), ["mcp"]);
  assert.equal(argsOf({ packageArguments: [{ type: "positional", isRequired: true }] }), null);
  assert.equal(argsOf({ packageArguments: [{ type: "named", name: "--root", value: "{folder}" }] }), null);
  assert.equal(argsOf({ runtimeArguments: [{ type: "named", name: "--node-options", value: "x" }] }), null);
});
