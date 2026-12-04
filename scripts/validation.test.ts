import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  BLOBS_ORIGIN, BUILDS_ORIGIN, MAX_BRIEF, SCRIPTS_ORIGIN, briefProblems, entryProblems, isBlobUrl, makerLogin, mirrorName,
  modelProblems, pluginProblems, policyProblems, sourceConfigProblems, speechProblems, engineProblems, ignoreProblems,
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
    { ...built, license: "GPL-3.0" },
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

test("a voice activity model is a support model with its role", () => {
  const vad = read("../speech/support/silero-vad.json");
  assert.deepEqual(speechProblems(vad, "support"), []);
  assert.notDeepEqual(speechProblems({ ...vad, role: "asr" }, "support"), []);
  assert.notDeepEqual(speechProblems({ ...vad, files: {} }, "support"), []);
  assert.notDeepEqual(speechProblems({ ...vad, package: undefined }, "support"), []);
  assert.notDeepEqual(speechProblems({ ...vad, package: [vad.package] }, "support"), []);
  assert.notDeepEqual(speechProblems({ ...vad, package: { ...vad.package, kind: "tar.bz2" } }, "support"), []);
  assert.notDeepEqual(speechProblems({ ...vad, package: { ...vad.package, size: 3 * 1024 * 1024 * 1024 } }, "support"), []);
  assert.notDeepEqual(speechProblems({ ...vad, package: { ...vad.package, mirror: "https://example.com/vad.onnx" } }, "support"), []);
  assert.deepEqual(speechProblems({ ...vad, package: { ...vad.package, mirror: `${BLOBS_ORIGIN}${vad.package.sha256}` } }, "support"), []);
  assert.notDeepEqual(speechProblems({ ...vad, files: { Model: "silero_vad.onnx" } }, "support"), []);
  assert.notDeepEqual(speechProblems({ ...vad, license: "CC-BY-4.0" }, "support"), []);
});

test("every hearing model in the registry is fit to ship and refuses a broken copy of itself", () => {
  for (const name of ["moonshine-base-en", "omnilingual-asr-300m", "parakeet-tdt-0-6b-v3", "qwen3-asr-0-6b", "whisper-large-v3-turbo"]) {
    const entry = read(`../speech/hearing/${name}.json`);
    assert.deepEqual(speechProblems(entry, "hearing"), [], name);
    for (const bad of [
      { ...entry, disk_mb: 0 },
      { ...entry, memory_mb: "1" },
      { ...entry, description: "x".repeat(81) },
      { ...entry, detects_language: "yes" },
      { ...entry, words: undefined },
      { ...entry, accuracy: 4 },
      { ...entry, languages: [] },
    ]) assert.notDeepEqual(speechProblems(bad, "hearing"), [], name);
  }
});

const text = read("../models/text/multilingual-e5-small.json");
const picture = read("../models/picture/siglip-base.json");
const captions = read("../models/captions/vit-gpt2-captions.json");

test("every text, picture and caption model in the registry is fit to ship", () => {
  assert.deepEqual(modelProblems(text, "text"), []);
  assert.deepEqual(modelProblems(picture, "picture"), []);
  assert.deepEqual(modelProblems(captions, "captions"), []);
  assert.notDeepEqual(modelProblems(text, "audio"), []);
  assert.notDeepEqual(modelProblems(text, "picture"), []);
});

test("a model's package files are each pinned by checksum and named by its files", () => {
  const [model, tokenizer, config] = text.package;
  for (const bad of [
    { ...text, package: [] },
    { ...text, package: [{ ...model, sha256: "ABC" }, tokenizer, config] },
    { ...text, package: [{ ...model, kind: "tar.bz2", folder: "x" }, tokenizer, config] },
    { ...text, package: [{ ...model, url: "https://example.com/model.onnx" }, tokenizer, config] },
    { ...text, package: [{ ...model, url: model.url.replace(/resolve\/[0-9a-f]+/, "resolve/main") }, tokenizer, config] },
    { ...text, package: [{ ...model, url: model.url.replace("onnx/model_quantized.onnx", "onnx/../model_quantized.onnx") }, tokenizer, config] },
    { ...text, package: [model, tokenizer, config, { ...config, url: config.url.replace("config.json", "extra.json") }] },
    { ...text, package: [model, tokenizer, config, config] },
    { ...text, package: [model, tokenizer] },
    { ...text, package: [{ ...model, size: 0 }, tokenizer, config] },
    { ...text, package: [null, tokenizer, config] },
    { ...text, files: { ...text.files, model: "other.onnx" } },
  ]) assert.notDeepEqual(modelProblems(bad, "text"), [], JSON.stringify(bad.package).slice(0, 160));
});

test("a one-file or archived model package names what is inside it", () => {
  const url = "https://huggingface.co/acme/one/resolve/0123456789abcdef0123456789abcdef01234567/model.onnx";
  const one = { ...text, package: { url, sha256: sha, size: 10, kind: "file" }, files: { model: "model.onnx", tokenizer: "model.onnx", config: "model.onnx" } };
  assert.deepEqual(modelProblems(one, "text"), []);
  assert.notDeepEqual(modelProblems({ ...one, files: { ...one.files, config: "config.json" } }, "text"), []);
  const archive = {
    ...text,
    package: { url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/x/e5.tar.bz2", sha256: sha, size: 10, kind: "tar.bz2", folder: "e5" },
    files: { model: "model.onnx", tokenizer: "tokenizer.json", config: "config.json" },
  };
  assert.deepEqual(modelProblems(archive, "text"), []);
  assert.notDeepEqual(modelProblems({ ...archive, package: { ...archive.package, folder: undefined } }, "text"), []);
  assert.notDeepEqual(modelProblems({ ...archive, files: { ...archive.files, model: "model.bin" } }, "text"), []);
  assert.notDeepEqual(modelProblems({ ...archive, files: { model: "model.onnx", config: "config.json" } }, "text"), []);
});

test("a model's recipe says exactly what it does and how to run it", () => {
  for (const [bad, group] of [
    [{ ...text, recipe: undefined }, "text"],
    [{ ...text, recipe: [] }, "text"],
    [{ ...text, recipe: { ...text.recipe, extra: 1 } }, "text"],
    [{ ...text, recipe: { text: { ...text.recipe.text, unknown: 1 } } }, "text"],
    [{ ...text, recipe: { text: { ...text.recipe.text, model: "missing" } } }, "text"],
    [{ ...text, recipe: { text: { ...text.recipe.text, max_tokens: 9000 } } }, "text"],
    [{ ...text, recipe: { text: { ...text.recipe.text, pooling: "max" } } }, "text"],
    [{ ...text, recipe: { text: { ...text.recipe.text, query_prefix: 1 } } }, "text"],
    [{ ...text, recipe: { text: { ...text.recipe.text, pad_to_max: "yes" } } }, "text"],
    [{ ...text, tasks: ["embed-text", "embed-text"] }, "text"],
    [{ ...text, tasks: ["embed-text", "label"] }, "text"],
    [{ ...text, tasks: ["summarize"] }, "text"],
    [{ ...text, tasks: [] }, "text"],
    [{ ...text, family: "whisper" }, "text"],
    [{ ...text, license: "CC-BY-4.0" }, "text"],
    [{ ...text, license: "MIT AND Apache-2.0" }, "picture"],
    [{ ...text, dimensions: 0 }, "text"],
    [{ ...text, languages: ["english"] }, "text"],
    [{ ...text, description: "" }, "text"],
    [{ ...text, source: "http://example.com" }, "text"],
    [{ ...picture, recipe: { ...picture.recipe, picture: { ...picture.recipe.picture, size: 8 } } }, "picture"],
    [{ ...picture, recipe: { ...picture.recipe, picture: { ...picture.recipe.picture, mean: [0.5, 0.5] } } }, "picture"],
    [{ ...picture, recipe: { ...picture.recipe, picture: { ...picture.recipe.picture, std: [0.5, 0, 0.5] } } }, "picture"],
    [{ ...picture, recipe: { ...picture.recipe, picture: { ...picture.recipe.picture, pooling: "sum" } } }, "picture"],
    [{ ...picture, recipe: { ...picture.recipe, picture: { ...picture.recipe.picture, crop: true } } }, "picture"],
    [{ ...picture, recipe: { ...picture.recipe, picture: { ...picture.recipe.picture, model: "nope" } } }, "picture"],
    [{ ...picture, recipe: { ...picture.recipe, label: "a photo" } }, "picture"],
    [{ ...picture, recipe: { picture: picture.recipe.picture, label: picture.recipe.label }, tasks: ["embed-picture", "label"] }, "picture"],
    [{ ...captions, recipe: { caption: { ...captions.recipe.caption, start_token: "x" } } }, "captions"],
    [{ ...captions, recipe: { caption: { ...captions.recipe.caption, decoder: "missing" } } }, "captions"],
    [{ ...captions, tasks: ["embed-text"] }, "captions"],
  ] as [any, string][]) assert.notDeepEqual(modelProblems(bad, group), [], JSON.stringify(bad).slice(0, 300));
  const sized = { ...picture, recipe: { ...picture.recipe, picture: { ...picture.recipe.picture, size: 224, mean: [0.5, 0.5, 0.5], std: [0.5, 0.5, 0.5] } } };
  assert.deepEqual(modelProblems(sized, "picture"), []);
  assert.deepEqual(modelProblems({ ...captions, dimensions: undefined }, "captions"), []);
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
  for (const id of ["agy", "claude", "codex", "gemini", "grok"]) assert.deepEqual(engineProblems(read(`../engines/${id}.json`)), [], id);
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
