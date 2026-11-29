import { readTried, writeTried, pinnedVersion, localVersion } from "./index.ts";

const ids = process.argv.slice(2);
if (!ids.length) {
  console.error("Usage: npm run tried <app id>...");
  process.exit(2);
}
const tried = readTried();
let failed = false;
for (const id of ids) {
  const version = localVersion(id) ?? pinnedVersion(id);
  if (!version) {
    console.error(`${id}: isn't pinned and has no local build, so there is no version to mark`);
    failed = true;
    continue;
  }
  tried[id] = version;
  console.log(`${id}: tried at ${version}`);
}
writeTried(tried);
if (failed) process.exit(1);
