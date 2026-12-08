import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { categorize, cut, digestOf, isCategory, slug, starsOf } from "./mcp_lib.ts";

test("names become slugs", () => {
  assert.equal(slug("  Hello, World!  "), "hello-world");
  assert.equal(slug("--x--"), "x");
});

test("a long line is cut at a word, with no trailing punctuation", () => {
  assert.equal(cut("short", 10), "short");
  assert.equal(cut("one  two\nthree", 20), "one two three");
  assert.equal(cut("alpha beta, gamma delta", 12), "alpha beta");
  assert.equal(cut("abcdefghijklmnop", 5), "abcde");
  assert.equal(cut("a bcdefghijklmnop", 10), "a bcdefghi");
});

test("an MCP server is filed by its name first, then its title, then its description", () => {
  assert.equal(categorize("plugins/testing-tools"), "testing");
  assert.equal(categorize("skills/claude", "Kubernetes helper"), "devops");
  assert.equal(categorize("", "", "Writes blog posts"), "writing");
  assert.equal(categorize("src/agents"), "general");
  assert.equal(categorize(undefined as unknown as string, "SQL explorer"), "data");
  for (const id of ["security", "media", "general"]) assert.equal(isCategory(id), true);
  assert.equal(isCategory("misc"), false);
});

test("two copies of the same text share a digest, whatever their spacing", () => {
  const one = digestOf("io.github.acme/server\r\n   ");
  assert.equal(one, digestOf("io.github.acme/server\n"));
  assert.match(one, /^[0-9a-f]{32}$/);
  assert.notEqual(one, digestOf("io.github.acme/other"));
});

test("stars are asked of GitHub in groups and kept for three days", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "misty-stars-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const cachePath = join(folder, "stars.json");
  writeFileSync(cachePath, JSON.stringify({
    "fresh/repo": { stars: 7, at: Date.now() },
    "stale/repo": { stars: 1, at: Date.now() - 4 * 24 * 3600 * 1000 },
  }));
  const before = process.env.GITHUB_TOKEN;
  process.env.GITHUB_TOKEN = "test-token";
  t.after(() => {
    if (before === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = before;
  });
  const queries: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://api.github.com/graphql");
    assert.equal((init.headers as Record<string, string>).authorization, "Bearer test-token");
    const { query } = JSON.parse(String(init.body));
    queries.push(query);
    const data = Object.fromEntries([...query.matchAll(/(r\d+):repository\(owner:"([^"]+)"/g)].map(([, key, owner]) => [key, owner === "gone" ? null : { stargazerCount: owner.length * 10 }]));
    return Response.json({ data });
  });
  const many = Array.from({ length: 150 }, (_, n) => `owner${n}/repo`);
  const stars = await starsOf(["fresh/repo", "stale/repo", "gone/repo", "stale/repo", ...many], cachePath);
  assert.equal(queries.length, 2);
  assert.equal(queries.some((query) => query.includes('"fresh"')), false);
  assert.equal(stars("fresh/repo"), 7);
  assert.equal(stars("stale/repo"), 50);
  assert.equal(stars("gone/repo"), 0);
  assert.equal(stars("owner1/repo"), 60);
  assert.equal(stars("unknown/repo"), 0);
  assert.equal(stars(null), 0);
  const kept = JSON.parse(readFileSync(cachePath, "utf8"));
  assert.equal(Object.keys(kept).length, 153);
  const again = await starsOf(["stale/repo"], cachePath);
  assert.equal(queries.length, 2);
  assert.equal(again("stale/repo"), 50);
});
