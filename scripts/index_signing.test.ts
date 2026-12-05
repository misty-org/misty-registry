import assert from "node:assert/strict";
import { createHash, createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import test from "node:test";
import { built, TOP_PER_CATEGORY } from "./build.ts";
import { pinOf, recipeIds, recipeOf, zipName } from "./build_apps.ts";
import { integrationOf, withIntegrations } from "./files.ts";
import { INDEX_SCHEMA, minified, pinnedApps, readPins, SCHEMA } from "./index.ts";
import { pinnedSdk } from "./integrations.ts";
import { CATEGORY_IDS, LISTINGS, MOST_ROOT_BYTES, MOST_SHARD_BYTES } from "./kinds.ts";
import { entryProblems } from "./lib.ts";

const sha256 = (text: string | Buffer) => createHash("sha256").update(text).digest("hex");

const document = built({ apps: pinnedApps() });

function pointers(root: any) {
  const found: { name: string; pointer: any }[] = [];
  for (const [name, pointer] of Object.entries(root.sections)) found.push({ name: `sections/${name}`, pointer });
  for (const [kind, listing] of Object.entries<any>(root.listings)) {
    found.push({ name: `${kind}/top`, pointer: listing.top });
    for (const [category, pointer] of Object.entries<any>(listing.categories)) found.push({ name: `${kind}/${category}`, pointer });
  }
  return found;
}

test("the root holds only pointers, each to a shard named and checked by its own checksum", () => {
  assert.equal(document.root.schema, INDEX_SCHEMA);
  assert.deepEqual(Object.keys(document.root).sort(), ["listings", "schema", "sections"]);
  assert.deepEqual(Object.keys(document.root.sections).sort(), ["apps", "categories", "engines", "ignore", "models", "picks", "speech", "tools"]);
  assert.deepEqual(Object.keys(document.root.listings), [...LISTINGS]);
  const named = pointers(document.root);
  for (const { name, pointer } of named) {
    const text = document.shards[pointer.path];
    assert.equal(typeof text, "string", pointer.path);
    assert.equal(pointer.sha256, sha256(text), pointer.path);
    assert.equal(pointer.size, Buffer.byteLength(text), pointer.path);
    assert.equal(pointer.path, `index/${name}.${pointer.sha256.slice(0, 12)}.json`);
    assert.ok(pointer.size <= MOST_SHARD_BYTES, pointer.path);
    assert.equal(JSON.parse(text).schema, INDEX_SCHEMA);
  }
  assert.deepEqual(new Set(named.map(({ pointer }) => pointer.path)), new Set(Object.keys(document.shards)));
  assert.ok(Buffer.byteLength(minified(document.root)) <= MOST_ROOT_BYTES);
});

test("the same folders always build the same index", () => {
  const again = built({ apps: pinnedApps() });
  assert.equal(minified(again.root), minified(document.root));
  assert.deepEqual(again.shards, document.shards);
  const fewer = built({ apps: pinnedApps().slice(1) });
  assert.notEqual(fewer.root.sections.apps.sha256, document.root.sections.apps.sha256);
  assert.equal(fewer.root.sections.engines.sha256, document.root.sections.engines.sha256);
});

test("each listing's categories hold every item once, and its top shard the first of each by rank", () => {
  for (const kind of LISTINGS) {
    const listing: any = document.root.listings[kind];
    const ids: string[] = [];
    for (const [category, pointer] of Object.entries<any>(listing.categories)) {
      assert.ok(CATEGORY_IDS.has(category), category);
      const shard = JSON.parse(document.shards[pointer.path]);
      assert.deepEqual([shard.kind, shard.category], [kind, category]);
      assert.equal(shard.items.length, pointer.count);
      assert.ok(shard.items.every((item: any) => item.category === category));
      const ranks = shard.items.map((item: any) => item.rank ?? 0);
      assert.deepEqual(ranks, [...ranks].sort((a, b) => b - a));
      ids.push(...shard.items.map((item: any) => item.id));
    }
    assert.equal(ids.length, listing.count, kind);
    assert.equal(new Set(ids).size, ids.length, kind);
    const top = JSON.parse(document.shards[listing.top.path]);
    assert.equal(top.kind, kind);
    const perCategory = new Map<string, number>();
    for (const item of top.items) perCategory.set(item.category, (perCategory.get(item.category) ?? 0) + 1);
    for (const [category, count] of perCategory) {
      assert.equal(count, Math.min(TOP_PER_CATEGORY, listing.categories[category].count), `${kind}/${category}`);
    }
  }
});

test("every pinned app in the index is fit to ship, and its category is read from its own file", () => {
  const apps = JSON.parse(document.shards[document.root.sections.apps.path]).data;
  assert.equal(apps.length, pinnedApps().length);
  for (const app of apps) {
    assert.deepEqual(entryProblems(app), [], app.id);
    assert.ok(CATEGORY_IDS.has(app.category), app.id);
  }
  const categories = JSON.parse(document.shards[document.root.sections.categories.path]).data;
  assert.deepEqual(categories.map((one: any) => one.id), [...CATEGORY_IDS]);
  assert.equal(readPins().schema, SCHEMA);
});

test("a signature over the root's exact bytes covers every shard through its checksum", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const body = minified({ ...document.root, published_at: "2026-11-30T00:00:00.000Z" });
  const signature = sign(null, Buffer.from(body), privateKey).toString("base64url");
  const sig = JSON.parse(`${JSON.stringify({ kid: "test", alg: "EdDSA", signature })}\n`);
  const raw = Buffer.from(publicKey.export({ format: "jwk" }).x!, "base64url");
  const carried = createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: raw.toString("base64url") }, format: "jwk" });
  assert.equal(verify(null, Buffer.from(body), carried, Buffer.from(sig.signature, "base64url")), true);
  assert.equal(verify(null, Buffer.from(body.replace("2026-11-30", "2026-12-01")), carried, Buffer.from(sig.signature, "base64url")), false);
  const other = generateKeyPairSync("ed25519").publicKey;
  assert.equal(verify(null, Buffer.from(body), other, Buffer.from(sig.signature, "base64url")), false);
  const engines = document.root.sections.engines;
  const tampered = `${document.shards[engines.path].trimEnd()} \n`;
  assert.notEqual(sha256(tampered), engines.sha256);
  const reroot = minified({ ...document.root, sections: { ...document.root.sections, engines: { ...engines, sha256: sha256(tampered) } }, published_at: "2026-11-30T00:00:00.000Z" });
  assert.equal(verify(null, Buffer.from(reroot), carried, Buffer.from(sig.signature, "base64url")), false);
});

test("a built app's recipe is pinned to full commits and named by its committed files", () => {
  const ids = recipeIds();
  assert.ok(ids.length > 0);
  for (const id of ids) {
    const recipe = recipeOf(id);
    assert.equal(recipe.id, id);
    const name = zipName(id, recipe);
    assert.match(name, new RegExp(`^${id}-web-${recipe.version.replace(/[.+]/g, "\\$&")}-[0-9a-f]{12}\\.zip$`));
    assert.equal(zipName(id, recipe), name);
    assert.notEqual(zipName(id, { ...recipe, sdk: "f".repeat(40) }), zipName(id, { ...recipe, sdk: "e".repeat(40) }));
  }
  assert.throws(() => recipeOf("no-such-build"), /builds\/no-such-build\/recipe\.json is missing/);
  const pin = pinOf("x", { version: "1.0.0", commit: "c".repeat(40), sdk: "d".repeat(40) }, "x.zip", Buffer.from("zip"));
  assert.deepEqual(pin, { id: "x", version: "1.0.0", commit: "c".repeat(40), sdk: "d".repeat(40), zip: "x.zip", sha256: sha256("zip"), size: 3 });
  assert.equal("ui" in pinOf("x", { version: "1", commit: "c" }, "x.zip", Buffer.alloc(0)), false);
  assert.match(pinnedSdk(), /^[0-9a-f]{40}$/);
});

test("an app's integration is refused before anything is bundled when it is out of place", async () => {
  assert.deepEqual(await integrationOf({ id: "x", manifest: { mcp: "frame" } }), {});
  assert.deepEqual(await integrationOf({ id: "x" }), {});
  await assert.rejects(integrationOf({ id: "x", manifest: { mcp: "integration", integration: "src/x.js" } }), /an integration goes under misty\//);
  await assert.rejects(integrationOf({ id: "x", manifest: { mcp: "integration", integration: "misty/x.js" }, integration_shared: "../craft" }), /integration_shared names a file/);
  await assert.rejects(integrationOf({ id: "no-such-app", manifest: { mcp: "integration", integration: "misty/x.js" } }), /apps\/no-such-app\/integration\.ts is missing/);
  await assert.rejects(integrationOf({ id: "x", build: true, manifest: { mcp: "integration", integration: "misty/x.js" }, integration_shared: "missing" }), /integrations\/missing\.ts is missing/);
  const excalidraw = pinnedApps().find((app) => app.id === "excalidraw");
  const { apps, problems, scripts } = await withIntegrations([
    { ...excalidraw, add_files: [{ path: "misty/old.js" }] },
    { id: "not-described-here", manifest: {} },
  ]);
  assert.deepEqual(problems, []);
  assert.equal(scripts.size, 0);
  assert.deepEqual(apps.map((app: any) => app.id), ["excalidraw", "not-described-here"]);
  assert.equal("add_files" in apps[0], false);
});

test("a build already hosted is fetched by its name, and one not yet hosted is none", async (t) => {
  const { BUILDS_URL, hostedBuild } = await import("./build_apps.ts");
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === `${BUILDS_URL}/there.zip`) return new Response("zip bytes");
    if (url === `${BUILDS_URL}/broken.zip`) return new Response("", { status: 503 });
    return new Response("", { status: 404 });
  });
  assert.deepEqual(await hostedBuild("there.zip"), Buffer.from("zip bytes"));
  assert.equal(await hostedBuild("missing.zip"), null);
  await assert.rejects(hostedBuild("broken.zip"), /broken\.zip answered 503/);
});
