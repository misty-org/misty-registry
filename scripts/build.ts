// Gathers every entry into the index: index.min.json, which publish.ts signs for every Misty, and the shards its
// listings are read from. Nothing of it is committed; it is built from the folders each time. Each section is built from its own folder; apps are the pins refresh wrote.
// What the blob step made, when it has run, goes in too: each listing's maker's `avatar` (mirror_images.ts), and each
// app's pictures as blobs with their addresses kept as `<field>_source`. An entry it has nothing for simply has none.
//   node scripts/build.ts          writes site/index.min.json and site/index/ (unsigned, for trying it locally)
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { currentApps } from "./files.ts";
import { INDEX_SCHEMA, minified, pinnedApps } from "./index.ts";
import { CATEGORIES, LISTINGS, PICKS } from "./kinds.ts";
import { makerLogin } from "./lib.ts";

const root = new URL("../", import.meta.url);
const entries = (folder: string) =>
  readdirSync(new URL(`${folder}/`, root))
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => JSON.parse(readFileSync(new URL(`${folder}/${name}`, root), "utf8")));

/** What a blob step wrote to work/, or nothing when it hasn't run. */
const made = (name: string) => (existsSync(new URL(`work/${name}`, root)) ? JSON.parse(readFileSync(new URL(`work/${name}`, root), "utf8")) : null);

/** A listing with its maker's face. */
function withAvatar(entry: any, images: any) {
  const avatar = images?.avatars?.[makerLogin(entry) ?? ""]?.url;
  return { ...entry, ...(avatar ? { avatar } : {}) };
}

/** An app's logo, banner and screenshots as their blobs, each keeping the address it was copied from. */
function appWithBlobs(app: any, images: any) {
  const blob = (address: unknown) => (typeof address === "string" ? images?.images?.[address]?.url : undefined);
  const out = { ...app };
  for (const key of ["logo", "banner"]) {
    const url = blob(app[key]);
    if (url) Object.assign(out, { [key]: url, [`${key}_source`]: app[key] });
  }
  const shots = Array.isArray(app.screenshots) ? app.screenshots.map(blob) : [];
  if (shots.length && shots.every(Boolean)) Object.assign(out, { screenshots: shots, screenshots_source: app.screenshots });
  return out;
}

/** A listing's entries, each written by hand in its folder. */
function listing(kind: (typeof LISTINGS)[number], images: any) {
  return existsSync(new URL(`${kind}/`, root)) ? entries(kind).map((entry) => withAvatar(entry, images)) : [];
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** The category and icon crop an app's own file here names, read at build so changing them needs no new pin. */
function appListing(id: string) {
  const path = new URL(`apps/${id}.json`, root);
  const file = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
  return {
    ...(typeof file.category === "string" ? { category: file.category } : {}),
    ...(typeof file.icon_crop === "number" ? { icon_crop: file.icon_crop } : {}),
  };
}

/** How many of each category's first entries a kind's top shard carries, for the shelves of its page. */
export const TOP_PER_CATEGORY = 12;

const byRank = (a: any, b: any) => (b.rank ?? 0) - (a.rank ?? 0) || a.id.localeCompare(b.id);

/**
 * The index as a root and its shards. The root holds nothing but pointers, each a path and the checksum and size of
 * what is there, so it stays small however much is listed: one per section (the categories, the picks, apps and
 * engines, read whole at launch) and, for each listing, its top shard
 * (the first few of each category by rank, which is all its page needs) and one shard per category, read when someone
 * opens that category or searches it. A shard is named by its own checksum so it never changes under its name, and is checked against
 * the root, which is what the signature covers.
 */
export function built({ apps = pinnedApps() } = {}) {
  const shards: Record<string, string> = {};
  const shard = (name: string, body: unknown) => {
    const text = minified(body);
    const hash = sha256(text);
    const path = `index/${name}.${hash.slice(0, 12)}.json`;
    shards[path] = text;
    return { path, sha256: hash, size: Buffer.byteLength(text) };
  };
  const images = made("images.json");
  const listings: Record<string, unknown> = {};
  for (const kind of LISTINGS) {
    const items = listing(kind, images).sort(byRank);
    const groups = new Map<string, any[]>();
    for (const item of items) groups.set(item.category, [...(groups.get(item.category) ?? []), item]);
    const categories: Record<string, unknown> = {};
    for (const [id] of CATEGORIES) {
      const group = groups.get(id);
      if (group) categories[id] = { ...shard(`${kind}/${id}`, { schema: INDEX_SCHEMA, kind, category: id, items: group }), count: group.length };
    }
    const top = [...groups.values()].flatMap((group) => group.slice(0, TOP_PER_CATEGORY));
    listings[kind] = { count: items.length, top: shard(`${kind}/top`, { schema: INDEX_SCHEMA, kind, items: top }), categories };
  }
  const section = (name: string, data: unknown) =>
    shard(`sections/${name}`, { schema: INDEX_SCHEMA, section: name, data });
  const index = {
    schema: INDEX_SCHEMA,
    sections: {
      categories: section("categories", CATEGORIES.map(([id, name]) => ({ id, name }))),
      picks: section("picks", PICKS.map((pick) => ({ ...pick, apps: pick.apps.filter((id) => apps.some((app) => app.id === id)) }))),
      apps: section("apps", apps.map((app) => appWithBlobs({ ...app, ...appListing(app.id) }, images))),
      engines: section("engines", entries("engines")),
    },
    listings,
  };
  return { root: index, shards };
}

/** Writes the index where it is served from: site/index.min.json and site/index/. */
export function write(document: ReturnType<typeof built>, stamp: Record<string, unknown> = {}) {
  const site = new URL("site/", root);
  rmSync(new URL("index/", site), { recursive: true, force: true });
  for (const [path, text] of Object.entries(document.shards)) {
    mkdirSync(new URL(".", new URL(path, site)), { recursive: true });
    writeFileSync(new URL(path, site), text);
  }
  const body = minified({ ...document.root, ...stamp });
  writeFileSync(new URL("index.min.json", site), body);
  return body;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const document = built({ apps: await currentApps() });
  write(document);
  const sizes = Object.entries(document.root.listings).map(([kind, one]: [string, any]) => `${one.count} ${kind}`);
  const biggest = Math.max(...Object.values(document.shards).map((text) => Buffer.byteLength(text)));
  console.log(`site/index.min.json written (${(Buffer.byteLength(JSON.stringify(document.root)) / 1024).toFixed(0)} KB); ${sizes.join(", ")}; ${Object.keys(document.shards).length} shards, the biggest ${(biggest / 1024).toFixed(0)} KB`);
}
