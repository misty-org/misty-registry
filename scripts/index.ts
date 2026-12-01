// The pins: for each listed app, the release (or built zip) it is pinned to, written by refresh.ts and read by
// everything that publishes. They are the one part of the index that is state rather than built from the folders.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

export const PINS = new URL("../pins.json", import.meta.url);
export const SCHEMA = 2;
/** The index's own shape: the root holds only checksummed pointers, to its sections and to each listing's shards. */
export const INDEX_SCHEMA = 3;

export const readPins = (): { schema: number; apps: any[] } => JSON.parse(readFileSync(PINS, "utf8"));
export const pinnedApps = () => readPins().apps ?? [];
export const writePins = (apps: any[]) =>
  writeFileSync(PINS, `${JSON.stringify({ schema: SCHEMA, apps: apps.map(({ add_files, ...app }) => app) }, null, 2)}\n`);

export const minified = (document: unknown) => `${JSON.stringify(document)}\n`;

export const TRIED = new URL("../tried.json", import.meta.url);
const LOCAL_APPS = new URL("../work/apps.local.json", import.meta.url);

const jsonAt = (url: URL) => (existsSync(url) ? JSON.parse(readFileSync(url, "utf8")) : null);

export const readTried = (): Record<string, string> => jsonAt(TRIED) ?? {};

export function writeTried(tried: Record<string, string>) {
  const sorted = Object.fromEntries(Object.keys(tried).sort().map((id) => [id, tried[id]]));
  writeFileSync(TRIED, `${JSON.stringify(sorted, null, 2)}\n`);
}

export const pinnedVersion = (id: string): string | undefined => {
  const version = pinnedApps().find((app) => app?.id === id)?.version;
  return typeof version === "string" ? version : undefined;
};

export const localVersion = (id: string): string | undefined => {
  const apps = jsonAt(LOCAL_APPS)?.apps;
  const version = Array.isArray(apps) ? apps.find((app) => app?.id === id)?.version : undefined;
  return typeof version === "string" ? version : undefined;
};

export function untried(id: string, tried = readTried(), version = pinnedVersion(id)): string | null {
  const seen = tried[id];
  if (!seen) return "nobody has tried it yet";
  if (version !== undefined && seen !== version) return `it was tried at ${seen}, and it is pinned to ${version} now`;
  return null;
}
