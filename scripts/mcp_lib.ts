import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { CATEGORY_IDS } from "./kinds.ts";

export const slug = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** One line cut at a word, never with an ellipsis. */
export function cut(text, most) {
  const one = String(text).replace(/\s+/g, " ").trim();
  if (one.length <= most) return one;
  const head = one.slice(0, most);
  const space = head.lastIndexOf(" ");
  return (space > most / 2 ? head.slice(0, space) : head).replace(/[\s,;:.-]+$/, "");
}

const RULES: [string, RegExp][] = [
  ["security", /secur|vulnerab|pentest|threat|crypto|owasp|malware|forensic/],
  ["testing", /\btest|\bqa\b|tdd|e2e|quality|playwright|cypress/],
  ["devops", /devops|deploy|kubernetes|docker|ci-?cd|infrastructure|terraform|cloud|\bsre\b|observab|monitoring|incident/],
  ["data", /\bdata|database|\bsql|analytics|\betl\b|warehouse|dashboard|spreadsheet|\bbi\b/],
  ["design", /design|\bux\b|\bui\b|figma|brand|visual|graphic|animation|canvas|theme|typograph/],
  ["marketing", /marketing|\bseo\b|growth|advertis|social media|copywrit|\bcro\b|campaign|\bads?\b/],
  ["business", /business|financ|sales|strategy|product manage|\bpm\b|legal|\bhr\b|recruit|project manage|operations|compliance|accounting/],
  ["science", /scien|biolog|chem|physic|medical|health|bioinformat|genom|clinical/],
  ["research", /research|academic|\bpaper|literature|citation/],
  ["media", /video|audio|music|image|photo|film|podcast|\b3d\b|\bgames?\b|gif|animation/],
  ["education", /teach|tutor|learn|course|education|lesson|student/],
  ["writing", /writ|editor|\bdocs?\b|documentation|blog|translat|content|\bnotes?\b|readme/],
  ["productivity", /productiv|obsidian|calendar|workflow|automation|email|\btasks?\b|planning/],
  ["integration", /\bmcp\b|integration|connector|slack|jira|notion|zapier|webhook|salesforce|hubspot/],
  ["development", /develop|\bcode|engineer|programming|software|backend|frontend|react|python|typescript|javascript|rust|\bgo\b|\bgit\b|github|\bapi\b|review|debug|refactor|architect|language/],
];

const NAME_WORDS = /\b(plugins?|skills?|agents?|commands?|claude|codex|gemini|cursor|src|packages?|external|official|community|examples?|templates?|\.claude|\.github|\.codex|\.gemini|\.agents)\b/g;

/**
 * The category an MCP server sorts under: the first rule that its name matches, else its title, else its
 * description. Always one of the registry's own categories, so the same thing is never filed under two spellings.
 */
export function categorize(...texts: string[]) {
  for (const [at, text] of texts.entries()) {
    const raw = String(text ?? "").toLowerCase();
    const lowered = at === 0 ? raw.replace(/[/_.-]+/g, " ").replace(NAME_WORDS, " ") : raw;
    for (const [id, rule] of RULES) if (rule.test(lowered)) return id;
  }
  return "general";
}

export const isCategory = (id: string) => CATEGORY_IDS.has(id);

/** A short digest of a text, with the spacing and line endings undone, for an id that must stay unique. */
export const digestOf = (text: string) =>
  createHash("sha256").update(String(text).replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").trim()).digest("hex").slice(0, 32);

const token = () => process.env.GITHUB_TOKEN || execFileSync("gh", ["auth", "token"], { encoding: "utf8" }).trim();

/** The stars of GitHub repositories, a hundred to a question and a few questions at once, kept for three days in work/. */
export async function starsOf(repos: string[], cachePath: string) {
  const cache: Record<string, { stars: number; at: number }> = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, "utf8")) : {};
  const fresh = Date.now() - 3 * 24 * 3600 * 1000;
  const todo = [...new Set(repos)].filter((repo) => !(cache[repo]?.at > fresh));
  const groups: string[][] = [];
  for (let i = 0; i < todo.length; i += 100) groups.push(todo.slice(i, i + 100));
  let next = 0;
  const worker = async () => {
    while (next < groups.length) {
      const group = groups[next++];
      const query = `query{${group.map((repo, n) => { const [owner, name] = repo.split("/"); return `r${n}:repository(owner:${JSON.stringify(owner)},name:${JSON.stringify(name)}){stargazerCount}`; }).join(" ")}}`;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const response = await fetch("https://api.github.com/graphql", {
            method: "POST",
            headers: { authorization: `Bearer ${token()}`, "content-type": "application/json", "user-agent": "misty-registry" },
            body: JSON.stringify({ query }),
          });
          const data = (await response.json())?.data;
          if (!data) throw new Error("no data");
          group.forEach((repo, n) => (cache[repo] = { stars: data[`r${n}`]?.stargazerCount ?? 0, at: Date.now() }));
          break;
        } catch {
          await new Promise((done) => setTimeout(done, 3000 * (attempt + 1)));
        }
      }
      if (next % 20 === 0) writeFileSync(cachePath, JSON.stringify(cache));
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  writeFileSync(cachePath, JSON.stringify(cache));
  return (repo: string | null) => (repo ? cache[repo]?.stars ?? 0 : 0);
}
