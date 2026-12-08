// What the registry lists, in one place: the kinds of listing and the categories they sort under.

/**
 * What Explore sorts apps by, and the MCP servers an agent connects to, each of which names one (`category`). Each
 * name is one word.
 */
export const CATEGORIES = [
  ["development", "Development"],
  ["design", "Design"],
  ["testing", "Testing"],
  ["security", "Security"],
  ["devops", "DevOps"],
  ["data", "Data"],
  ["writing", "Writing"],
  ["marketing", "Marketing"],
  ["business", "Business"],
  ["research", "Research"],
  ["science", "Science"],
  ["media", "Media"],
  ["education", "Education"],
  ["games", "Games"],
  ["productivity", "Productivity"],
  ["integration", "Integrations"],
  ["general", "General"],
] as const;

export const CATEGORY_IDS = new Set<string>(CATEGORIES.map(([id]) => id));

export const PICKS = [
  {
    id: "everyday",
    title: "Everyday tools",
    detail: "On your computer",
    apps: ["it-tools", "cyberchef", "photocraft", "pdfcraft"],
  },
] as const;

/**
 * The kinds of listing the hand-written folders fill. Each is a shard of the index of its own, read only when someone
 * opens it. An app and an engine have their own shapes and are not listings.
 *
 * - mcps: MCP servers, the connectors an agent is given, picked by hand (`mcps/<id>.json`): a hosted one reached at its
 *   address, one that runs from a package its maker published, or both.
 */
export const LISTINGS = ["mcps"] as const;
export type Listing = (typeof LISTINGS)[number];

/** The most the root index and one shard may be, in bytes: past these a listing is split further, never read whole. */
export const MOST_ROOT_BYTES = 1 << 20;
export const MOST_SHARD_BYTES = 6 << 20;
