import { createHash } from "node:crypto";
import { withIntegrations } from "./files.ts";
import { r2Get, r2Put } from "./r2.ts";

const current = await withIntegrations();
if (current.problems.length) throw new Error(current.problems.join("\n"));

let failed = false;
for (const [sha256, file] of current.scripts) {
  try {
    const key = `files/${sha256}.js`;
    const hosted = await r2Get(key);
    if (hosted) {
      if (createHash("sha256").update(hosted).digest("hex") !== sha256) throw new Error(`${key} is hosted with other content`);
      console.log(`${file.id}: ${key} is hosted`);
      continue;
    }
    await r2Put(key, file.file, "text/javascript; charset=utf-8", "public, max-age=31536000, immutable");
    console.log(`${file.id}: ${key} uploaded`);
  } catch (error) {
    console.error(`${file.id}: ${error.message}`);
    failed = true;
  }
}
if (failed) process.exitCode = 1;
