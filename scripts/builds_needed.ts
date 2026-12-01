import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { recipeIds, recipeOf, zipName } from "./build_apps.ts";
import { r2Head } from "./r2.ts";

const root = join(import.meta.dirname, "..");
const missing: string[] = [];
let rust = false;
for (const id of recipeIds()) {
  const name = zipName(id, recipeOf(id));
  if (await r2Head(`apps/${name}`)) continue;
  missing.push(id);
  if (/\b(trunk|cargo|rustup)\b/.test(readFileSync(join(root, "builds", id, "build.sh"), "utf8"))) rust = true;
}
console.log(missing.length ? `to build: ${missing.join(", ")}` : "every build is hosted");
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `rust=${rust}\n`);
