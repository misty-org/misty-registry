import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BUILT, BUILDS_URL, build, hostedBuild, pinOf, recipeIds, recipeOf, savePin, zipName } from "./build_apps.ts";
import { r2Put } from "./r2.ts";

const wanted = process.argv.slice(2);
const ids = wanted.length ? wanted : recipeIds();
let failed = false;
for (const id of ids) {
  try {
    const recipe = recipeOf(id);
    const name = zipName(id, recipe);
    const already = await hostedBuild(name);
    if (already) {
      mkdirSync(BUILT, { recursive: true });
      writeFileSync(join(BUILT, name), already);
      const pin = pinOf(id, recipe, name, already);
      savePin(pin);
      console.log(`${id}: ${name} is hosted, sha256 ${pin.sha256}`);
      continue;
    }
    const made = build(id);
    await r2Put(`apps/${name}`, made.file, "application/zip", "public, max-age=31536000, immutable");
    const back = await hostedBuild(name);
    const check = back && pinOf(id, recipe, name, back);
    if (!check || check.sha256 !== made.pin.sha256) throw new Error(`${name} didn't come back as it was uploaded`);
    console.log(`${id}: ${name} built and uploaded`);
  } catch (error) {
    console.error(`${id}: ${error.message}`);
    failed = true;
  }
}
if (failed) {
  process.exitCode = 1;
} else {
  execFileSync(process.execPath, [join(import.meta.dirname, "refresh.ts"), ...ids], {
    stdio: "inherit",
    env: { ...process.env, REGISTRY_BUILDS_URL: BUILDS_URL },
  });
  console.log("pins.json now pins the hosted builds: commit it.");
}
