import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  BLOBS_ORIGIN, BUILDS_ORIGIN, MAX_BRIEF, SCRIPTS_ORIGIN, briefProblems, entryProblems, isBlobUrl, makerLogin, mirrorName,
  pluginProblems, policyProblems, sourceConfigProblems, engineProblems, ignoreProblems,
  toolProblems, mcpProblems,
} from "./lib.ts";

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

const sha = "a".repeat(64);
const app = {
  id: "photocraft", name: "PhotoCraft", description: "Open-source image editor", maker: "storytold",
  upstream: "storytold/photocraft", license: "MIT", version: "0.23.1", tag: "v0.23.1",
  source: "https://github.com/storytold/photocraft/releases/download/v0.23.1/photocraft-web-0.23.1.zip",
  url: `${BUILDS_ORIGIN}${mirrorName("photocraft", "0.23.1", sha)}`,
  sha256: sha, size: 16064050,
  logo: "https://raw.githubusercontent.com/storytold/photocraft/v0.23.1/assets/icon.png",
  manifest: { name: "PhotoCraft", logo: "logo.png", entry: "index.html", category: "image", permissions: ["files"] },
  add_copies: [], strip_top: true,
};

test("a mirror is named by its app, version and the start of its checksum", () => {
  assert.equal(mirrorName("x", "1.0.0", "0123456789abcdef"), "x-1.0.0-0123456789ab.zip");
  assert.equal(isBlobUrl(`${BLOBS_ORIGIN}${sha}`), true);
  assert.equal(isBlobUrl(`${BLOBS_ORIGIN}${sha.toUpperCase()}`), false);
  assert.equal(isBlobUrl(`${BLOBS_ORIGIN}${sha}.png`), false);
  assert.equal(isBlobUrl(42), false);
  assert.equal(makerLogin({ source: { repo: "Anthropics/skills" } }), "anthropics");
  assert.equal(makerLogin({ source: { repo: "-bad/skills" } }), null);
  assert.equal(makerLogin(null), null);
});

test("an app's pinned checksum and size are what its mirror is named and checked by", () => {
  assert.deepEqual(entryProblems(app), []);
  const other = "b".repeat(64);
  assert.notDeepEqual(entryProblems({ ...app, sha256: other }), []);
  assert.deepEqual(entryProblems({ ...app, sha256: other, url: `${BUILDS_ORIGIN}${mirrorName(app.id, app.version, other)}` }), []);
  for (const bad of [
    { ...app, size: 256 * 1024 * 1024 + 1 },
    { ...app, size: 1.5 },
    { ...app, sha256: undefined },
    { ...app, source: app.source.replace(".zip", ".tar.gz") },
    { ...app, upstream: "not a repo" },
    { ...app, name: " " },
    { ...app, description: "x".repeat(201) },
    { ...app, tag: "../v1" },
    { ...app, icon_render: "neon" },
    { ...app, banner: "https://example.com/banner.png" },
    { ...app, screenshots: Array(9).fill(app.logo) },
    { ...app, manifest: undefined },
    { ...app, manifest: { ...app.manifest, entry: "index.js" } },
    { ...app, manifest: { ...app.manifest, logo: "/abs.png" } },
    { ...app, manifest: { ...app.manifest, version: "1" } },
    { ...app, manifest: { ...app.manifest, permissions: ["files", "files"] } },
    { ...app, manifest: { ...app.manifest, mcp: "sidecar" } },
    { ...app, manifest: { ...app.manifest, category: "games" } },
    { ...app, manifest: { ...app.manifest, server: true } },
    { ...app, add_copies: "none" },
    { ...app, add_files: "misty/a.js" },
    { ...app, tests: [] },
    {},
  ]) assert.notDeepEqual(entryProblems(bad), [], JSON.stringify(bad).slice(0, 120));
  assert.deepEqual(entryProblems({ ...app, war: true, source: app.source.replace(".zip", ".war") }), []);
  assert.deepEqual(entryProblems({ ...app, icon_render: "plate-dark", banner: "https://raw.githubusercontent.com/storytold/photocraft/v1/b.jpg" }), []);
});

test("an app's server on this computer is one of its packages, and the app asks for local", () => {
  const tsunagu = {
    id: "tsunagu", name: "Tsunagu", maker: "Moku Project", source: "https://github.com/moku-project/Tsunagu",
    license: "Apache-2.0", version: "0.8.1",
    platforms: {
      "macos-aarch64": {
        url: "https://github.com/moku-project/Tsunagu/releases/download/v0.8.1/tsunagu-darwin-arm64.tar.gz",
        sha256: "4".repeat(64), size: 1000, bin: "tsunagu-darwin-arm64/tsunagu",
      },
    },
    server: {
      ports: { http: 6007 },
      args: ["--data-dir", "{data}"],
      env: { TSUNAGU_ADDR: "127.0.0.1:{port.http}" },
      config: { file: "tsunagu.toml", set: { allowed_origins: "{origins}" } },
      ready: "TSUNAGU_READY",
    },
  };
  const served = (permissions, packages) => ({
    ...app, permissions, manifest: { ...app.manifest, permissions }, ...(packages ? { packages } : {}),
  });
  assert.deepEqual(entryProblems(served(["local"], [tsunagu])), []);
  for (const bad of [
    served(["local"]),
    served([], [tsunagu]),
    { ...served(["local"], [tsunagu]), manifest: { ...app.manifest, permissions: ["local"], local_server: { name: "Tsunagu", port: 6007 } } },
    served(["local"], [tsunagu, tsunagu]),
    served(["local"], [{ ...tsunagu, server: { ...tsunagu.server, ports: { http: 80 } } }]),
    served(["local"], [{ ...tsunagu, server: { ...tsunagu.server, env: { TSUNAGU_ADDR: "127.0.0.1:{port.sync}" } } }]),
    served(["local"], [{ ...tsunagu, server: { ...tsunagu.server, ready: "" } }]),
    served(["local"], [{ ...tsunagu, platforms: { "linux-x86_64": tsunagu.platforms["macos-aarch64"] } }]),
  ]) assert.notDeepEqual(entryProblems(bad), [], JSON.stringify(bad.packages ?? bad.manifest).slice(0, 120));
});

test("a built app names its commit and is served from the registry's own builds", () => {
  const built = {
    ...app, built: true, commit: "c".repeat(40), source: undefined,
    url: `${BUILDS_ORIGIN}photocraft-web-0.23.1-abcdef012345.zip`,
  };
  assert.deepEqual(entryProblems(built), []);
  for (const bad of [
    { ...built, commit: "main" },
    { ...built, license: "MPL-2.0" },
    { ...built, url: "https://example.com/photocraft.zip" },
    { ...built, url: `${BUILDS_ORIGIN}photocraft.tar.gz` },
    { ...built, url: "file:///tmp/photocraft.zip" },
  ]) assert.notDeepEqual(entryProblems(bad), [], JSON.stringify(bad).slice(0, 120));
  assert.deepEqual(entryProblems({ ...built, url: "file:///tmp/photocraft.zip" }, { local: true }), []);
});

test("an added script is pinned by its checksum on the registry's own address", () => {
  const file = { path: "misty/integration.js", url: `${SCRIPTS_ORIGIN}${sha}.js`, sha256: sha, size: 2048 };
  assert.deepEqual(entryProblems({ ...app, add_files: [file] }), []);
  for (const bad of [
    { ...file, path: "integration.js" },
    { ...file, path: "misty/integration.ts" },
    { ...file, path: "misty/../x.js" },
    { ...file, url: `${SCRIPTS_ORIGIN}${"b".repeat(64)}.js` },
    { ...file, sha256: "XYZ" },
    { ...file, size: 256 * 1024 + 1 },
    { ...file, content: "alert(1)" },
    null,
  ]) assert.notDeepEqual(entryProblems({ ...app, add_files: [bad] }), [], JSON.stringify(bad));
  const local = { ...file, url: `file:///tmp/work/files/${sha}.js` };
  assert.notDeepEqual(entryProblems({ ...app, add_files: [local] }), []);
  assert.deepEqual(entryProblems({ ...app, add_files: [local] }, { local: true }), []);
  assert.notDeepEqual(entryProblems({ ...app, add_files: [{ ...local, url: "file:///tmp/other.js" }] }, { local: true }), []);
});

test("an app brings no server of its own", () => {
  assert.notDeepEqual(entryProblems({ ...app, manifest: { ...app.manifest, server: true } }), []);
  assert.notDeepEqual(entryProblems({ ...app, server_program: { program: "server" } }), []);
});

test("a manifest's brief is a bounded text for agents", () => {
  assert.deepEqual(briefProblems({}), []);
  assert.deepEqual(briefProblems({ brief: "Draws pictures." }), []);
  assert.deepEqual(briefProblems({ brief: "x".repeat(MAX_BRIEF) }), []);
  assert.deepEqual(briefProblems({ brief: "x".repeat(MAX_BRIEF + 1) }, "y"), [`y: manifest brief must be a text for agents of at most ${MAX_BRIEF} characters`]);
  assert.notDeepEqual(briefProblems({ brief: "   " }), []);
  assert.notDeepEqual(briefProblems({ brief: 3 }), []);
  assert.notDeepEqual(entryProblems({ ...app, manifest: { ...app.manifest, brief: "" } }), []);
});

test("a page that runs code from strings or inline scripts must say so in its manifest", () => {
  const evals = ["eval('1')", "new Function('return 1')", "Function(\"return 1\")", "setTimeout('go()', 1)", "setInterval(\"go()\", 1)"];
  for (const code of evals) {
    assert.equal(policyProblems("x", {}, { integration: code, integrationPath: "misty/integration.js" }).length, 1, code);
    assert.deepEqual(policyProblems("x", { eval_scripts: true }, { integration: code, integrationPath: "misty/integration.js" }), [], code);
  }
  for (const code of ["// eval('1')", "/* new Function('x') */", "retrieval(x)", "obj.Function('x')", "setTimeout(go, 1)"]) {
    assert.deepEqual(policyProblems("x", {}, { integration: code }), [], code);
  }
  const inline = "<html><script>go()</script><script src=a.js></script><script type=\"application/json\">{}</script></html>";
  assert.deepEqual(policyProblems("x", {}, { page: inline, pagePath: "index.html" }), ["x: index.html has 1 inline script(s), which its page refuses without inline_scripts"]);
  assert.equal(policyProblems("x", {}, { page: "<button onclick=\"go()\">", pagePath: "a.html" }).length, 1);
  assert.equal(policyProblems("x", {}, { page: "<a href=\"javascript:go()\">", pagePath: "a.html" }).length, 1);
  assert.equal(policyProblems("x", {}, { page: "<script type=module>go()</script><a href='javascript:x'>", pagePath: "a.html" }).length, 2);
  assert.deepEqual(policyProblems("x", {}, { page: "<!-- <script>go()</script> --><script> </script>" }), []);
  assert.deepEqual(policyProblems("x", { inline_scripts: true }, { page: inline }), []);
  assert.deepEqual(policyProblems("x", {}, {}), []);
});

test("a plugin says what it brings, at least one thing", () => {
  const plugin = {
    id: "acme-tools", name: "Acme tools", description: "Tools for Acme", maker: "acme", category: "development",
    license: "MIT", source: { repo: "acme/plugins", commit: "d".repeat(40), path: "plugins/tools" },
    includes: { skills: 2, agents: 0, commands: 1, hooks: false, mcp: false },
  };
  assert.deepEqual(pluginProblems(plugin), []);
  assert.deepEqual(pluginProblems({ ...plugin, includes: { skills: 0, agents: 0, commands: 0, hooks: false, mcp: true } }), []);
  for (const bad of [
    { ...plugin, includes: undefined },
    { ...plugin, includes: { ...plugin.includes, skills: -1 } },
    { ...plugin, includes: { ...plugin.includes, hooks: 1 } },
    { ...plugin, includes: { ...plugin.includes, themes: 1 } },
    { ...plugin, includes: { skills: 0, agents: 0, commands: 0, hooks: false, mcp: false } },
    { ...plugin, source: { ...plugin.source, branch: "main" } },
    { ...plugin, source: undefined },
    { ...plugin, category: "misc" },
    { ...plugin, digest: "abc" },
    { ...plugin, rank: -1 },
    { ...plugin, also: Array(9).fill({ repo: "a/b", path: "." }) },
    { ...plugin, also: [{ repo: "a/b", path: "../x" }] },
    { ...plugin, name: "x".repeat(81) },
    { ...plugin, description: " " },
  ]) assert.notDeepEqual(pluginProblems(bad), [], JSON.stringify(bad).slice(0, 120));
  assert.deepEqual(pluginProblems({ ...plugin, digest: "e".repeat(32), rank: 10, also: [{ repo: "b/c", path: "." }] }), []);
});

test("every engine, tool, ignore template and MCP server in the registry is fit to ship", () => {
  for (const id of ["agy", "claude", "codex", "grok"]) assert.deepEqual(engineProblems(read(`../engines/${id}.json`)), [], id);
  assert.notDeepEqual(engineProblems({ id: "x", name: "X", install: { route: "npm", npm: "Bad Name" } }), []);
  assert.notDeepEqual(engineProblems({ id: "x", name: "X", maker: " ", install: { route: "none" } }), []);
  assert.notDeepEqual(engineProblems({ id: "x", name: "X", source: "http://x", install: { route: "none" } }), []);
  assert.notDeepEqual(engineProblems({ id: "x", name: "X", install: { route: "none", windows: "script" } }), []);
  assert.notDeepEqual(engineProblems(undefined), []);
  assert.notDeepEqual(ignoreProblems({ id: "xy", name: "X", markers: ["package.json"], rules: ["dist", "dist"] }), []);
  assert.deepEqual(ignoreProblems({ id: "xy", name: "X", markers: ["package.json", "*.csproj", "venv/"], rules: ["dist", "*.log"] }), []);
  const linux = {
    id: "gh", name: "GitHub CLI", maker: "GitHub", source: "https://github.com/cli/cli", license: "MIT", version: "2.106.0",
    platforms: { "linux-x86_64": { url: "https://github.com/cli/cli/releases/download/v2.106.0/gh_linux_amd64.tar.gz", sha256: sha, size: 10, bin: "gh/bin/gh" } },
  };
  assert.deepEqual(toolProblems(linux), []);
  assert.notDeepEqual(toolProblems({ ...linux, platforms: { "linux-x86_64": { ...linux.platforms["linux-x86_64"], url: linux.platforms["linux-x86_64"].url.replace(".tar.gz", ".zip") } } }), []);
  assert.deepEqual(toolProblems({ ...linux, platforms: { "linux-x86_64": { ...linux.platforms["linux-x86_64"], url: "https://github.com/cli/cli/releases/download/v2.106.0/gh", bin: "gh" } } }), []);
  assert.notDeepEqual(toolProblems({ ...linux, platforms: { "linux-x86_64": { ...linux.platforms["linux-x86_64"], mirror: "x" } } }), []);
  assert.notDeepEqual(toolProblems({ ...linux, description: "x".repeat(301) }), []);
  assert.notDeepEqual(toolProblems({ ...linux, version: "" }), []);
  for (const id of ["notion", "context7", "chrome-devtools"]) assert.deepEqual(mcpProblems(read(`../mcps/${id}.json`)), [], id);
});

test("an MCP server's package, address and registry name are each checked", () => {
  const local = {
    id: "example", name: "Example", description: "Example tools", maker: "example", category: "development",
    homepage: "https://example.com", package: { type: "pypi", identifier: "example-mcp", version: "1.2.3", args: ["serve"] },
    registry: { name: "io.github.example/mcp" },
  };
  assert.deepEqual(mcpProblems(local), []);
  for (const bad of [
    { ...local, homepage: "http://example.com" },
    { ...local, remote: { url: "https://x.example/{tenant}/mcp" } },
    { ...local, remote: { url: "https://x.example/mcp", headers: {} } },
    { ...local, package: null },
    { ...local, package: { ...local.package, identifier: "two words" } },
    { ...local, package: { ...local.package, version: "" } },
    { ...local, package: { ...local.package, args: ["a\nb"] } },
    { ...local, package: { ...local.package, args: [""] } },
    { ...local, package: { ...local.package, transport: "stdio" } },
    { ...local, env: [{ name: "KEY", secret: "yes", required: true }] },
    { ...local, env: [{ name: "KEY", secret: true, required: true, value: "x" }] },
    { ...local, env: Array(17).fill({ name: "KEY", secret: true, required: true }) },
    { ...local, registry: { name: "not-a-name" } },
    { ...local, registry: { name: "a/b", version: "1" } },
  ]) assert.notDeepEqual(mcpProblems(bad), [], JSON.stringify(bad).slice(0, 120));
});

test("a source's settings are bounded and say only what the crawl reads", () => {
  const source = { id: "acme", name: "Acme", repo: "acme/skills", skills: { paths: ["skills"] } };
  assert.deepEqual(sourceConfigProblems(source), []);
  assert.deepEqual(sourceConfigProblems({ ...source, maker: "Acme", ref: "release/v1", limit: 10, priority: 5, plugins: { index: ".claude-plugin/marketplace.json" } }), []);
  for (const bad of [
    { ...source, id: "a".repeat(33) },
    { ...source, name: "x".repeat(61) },
    { ...source, maker: "" },
    { ...source, ref: "bad ref" },
    { ...source, limit: 0 },
    { ...source, limit: 1001 },
    { ...source, priority: 1.5 },
    { ...source, skills: [] },
    { ...source, skills: { paths: ["skills"], index: "x" } },
    { ...source, skills: { paths: Array(33).fill("x") } },
    { ...source, plugins: {} },
    { ...source, plugins: { index: "../marketplace.json" } },
    null,
  ]) assert.notDeepEqual(sourceConfigProblems(bad), [], JSON.stringify(bad));
});
