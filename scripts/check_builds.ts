import { BUILDS_URL, recipeIds, recipeOf, zipName } from "./build_apps.ts";
import { pinnedApps } from "./index.ts";

const pins = new Map(pinnedApps().map((app) => [app.id, app]));
const problems: string[] = [];
for (const id of recipeIds()) {
  const pin = pins.get(id);
  const name = zipName(id, recipeOf(id));
  if (!pin) {
    problems.push(`${id}: not in pins.json; run npm run ship:apps ${id} and commit pins.json`);
    continue;
  }
  if (pin.url !== `${BUILDS_URL}/${name}`) {
    problems.push(`${id}: pinned to ${pin.url}, but its recipe builds ${name}; run npm run ship:apps ${id} and commit pins.json`);
    continue;
  }
  const response = await fetch(pin.url, { method: "HEAD", headers: { "user-agent": "misty-registry" } });
  const size = Number(response.headers.get("content-length"));
  if (!response.ok) problems.push(`${id}: ${pin.url} answered ${response.status}; run npm run ship:apps ${id}`);
  else if (size !== pin.size) problems.push(`${id}: ${pin.url} is ${size} bytes, pins.json says ${pin.size}`);
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`every build is hosted as pinned (${recipeIds().length})`);
}
