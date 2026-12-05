import { CATEGORY_IDS, MOST_ALSO } from "./kinds.ts";

export const ID = /^[a-z][a-z0-9-]{1,62}$/;
export const VERSION = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/;
export const SHA256 = /^[0-9a-f]{64}$/;
/**
 * Licenses a listed app may carry: OSI-approved ones, copyleft included, since an app runs unmodified and apart from
 * Misty. Source-available licenses (BUSL, SSPL, Elastic, Commons Clause) aren't taken. The same list as misty's
 * `src-tauri/features/apps/resolve.rs`, plus the dual MIT/Apache choice.
 */
export const LICENSES = new Set([
  "0BSD", "AFL-3.0", "AGPL-3.0", "Apache-2.0", "Artistic-2.0", "BSD-2-Clause", "BSD-3-Clause", "BSD-3-Clause-Clear",
  "BSL-1.0", "ECL-2.0", "EPL-1.0", "EPL-2.0", "EUPL-1.1", "EUPL-1.2", "GPL-2.0", "GPL-3.0", "ISC", "LGPL-2.1",
  "LGPL-3.0", "LPPL-1.3c", "MIT", "MIT-0", "MPL-2.0", "MS-PL", "MS-RL", "MulanPSL-2.0", "NCSA", "OFL-1.1", "OSL-3.0",
  "PostgreSQL", "UPL-1.0", "Unlicense", "Zlib", "MIT OR Apache-2.0",
]);
export const BUILT_LICENSES = new Set(["MIT", "Apache-2.0", "MIT OR Apache-2.0", "GPL-3.0", "AGPL-3.0"]);
export const CATEGORIES = new Set(["tools", "text", "canvas", "scene", "image", "timeline", "pages", "table", "notebook", "records", "map"]);
export const PERMISSIONS = new Set(["files", "chat.post", "rooms", "members", "agents", "local"]);
/** The most a maker's release may be, as Misty's installer allows. */
export const MAX_ZIP_BYTES = 256 * 1024 * 1024;

const safePath = (path) =>
  typeof path === "string" && path !== "" && !path.includes("\\") && !path.includes(":") &&
  path.split("/").every((part) => part !== "" && part !== "." && part !== "..");

/** The platforms Misty runs on, for the command-line Tools it runs. */
export const PLATFORMS = new Set([
  "macos-aarch64",
  "macos-x86_64",
  "linux-x86_64",
  "linux-aarch64",
]);

export const SCRIPTS_ORIGIN = "https://registry.mistysys.com/files/";
/** Where every blob is served: a file named by the sha256 of its exact bytes, uploaded once and never replaced. */
export const BLOBS_ORIGIN = "https://registry.mistysys.com/blobs/";
/** The most a listing's bundle may be, compressed. */
export const MAX_BUNDLE_BYTES = 64 * 1024 * 1024;

export const isBlobUrl = (url) => typeof url === "string" && url.startsWith(BLOBS_ORIGIN) && SHA256.test(url.slice(BLOBS_ORIGIN.length));

/** A blob as an entry names it: its address on the registry, which is its checksum, and its size. */
function blobProblems(blob, need, what, most, keys = ["url", "sha256", "size"]) {
  need(blob && typeof blob === "object", `${what} must be a blob`);
  need(typeof blob?.sha256 === "string" && SHA256.test(blob.sha256), `${what} sha256 must be 64 lowercase hex digits`);
  need(typeof blob?.url === "string" && blob.url === `${BLOBS_ORIGIN}${blob?.sha256}`, `${what} url must be its blob on the registry, named by its sha256`);
  need(Number.isInteger(blob?.size) && blob.size > 0 && blob.size <= most, `${what} size must be its bytes, within the limit`);
  need(Object.keys(blob ?? {}).every((key) => keys.includes(key)), `${what} says only ${keys.join(", ")}`);
}

const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

/**
 * The GitHub login whose face a listing wears: its repository's owner, or for an MCP server the owner its MCP registry
 * name says it is published by (`io.github.<login>/…`). Lowercase, as logins don't tell case apart.
 */
export function makerLogin(entry) {
  const owner = entry?.source?.repo?.split("/")[0] ?? /^io\.github\.([^/]+)\//.exec(entry?.registry?.name ?? "")?.[1];
  return typeof owner === "string" && LOGIN.test(owner) ? owner.toLowerCase() : null;
}

/**
 * A picture the registry mirrored: the entry's field is then its blob and `<field>_source` the address it was copied
 * from, which must pass the same check the field would without the mirror.
 */
const mirroredPicture = (app, key, ok) =>
  app?.[`${key}_source`] === undefined ? app?.[key] === undefined || ok(app[key]) : isBlobUrl(app?.[key]) && ok(app[`${key}_source`]);
export const MAX_SCRIPT_BYTES = 256 * 1024;

function scriptProblems(file, need, what, { local = false } = {}) {
  need(file && typeof file === "object", `${what} needs its file`);
  need(typeof file?.sha256 === "string" && SHA256.test(file.sha256), `${what} sha256 must be 64 lowercase hex digits`);
  need(Number.isInteger(file?.size) && file.size > 0 && file.size <= MAX_SCRIPT_BYTES, `${what} size must be its bytes, within 256 KB`);
  need(
    typeof file?.url === "string" &&
      (file.url === `${SCRIPTS_ORIGIN}${file.sha256}.js` || (local && file.url.startsWith("file:///") && file.url.endsWith(`/${file.sha256}.js`))),
    `${what} is a script on the registry's address, named by its checksum`,
  );
  need(!("content" in (file ?? {})), `${what} carries no source: Misty fetches it by its checksum`);
}

/** Problems with one registry entry, as sentences. An empty list means it is fit to ship. */
export const BUILDS_ORIGIN = "https://registry.mistysys.com/apps/";

export const MAX_BRIEF = 2000;

export function briefProblems(manifest, id = "?") {
  const brief = manifest?.brief;
  if (brief === undefined) return [];
  if (typeof brief === "string" && brief.trim() !== "" && brief.length <= MAX_BRIEF) return [];
  return [`${id}: manifest brief must be a text for agents of at most ${MAX_BRIEF} characters`];
}

/**
 * The name a maker's release is mirrored under in the bucket: the app, its version and the start of its checksum, so a
 * zip is uploaded once and never replaced.
 */
export const mirrorName = (id, version, sha256) => `${id}-${version}-${String(sha256).slice(0, 12)}.zip`;

export function entryProblems(app, { local = false } = {}) {
  const problems = [];
  const need = (ok, text) => ok || problems.push(`${app?.id ?? "?"}: ${text}`);
  const upstream = typeof app?.upstream === "string" ? app.upstream : "";
  need(typeof app?.id === "string" && ID.test(app.id), "id must be lowercase letters, digits and hyphens");
  need(typeof app?.name === "string" && app.name.trim() !== "", "needs a name");
  need(
    app?.description === undefined || (typeof app.description === "string" && app.description.length <= 200),
    "description must be a short line",
  );
  need(typeof app?.maker === "string" && app.maker.trim() !== "", "needs a maker, who is credited in the directory");
  need(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(upstream), "upstream must be the maker's repository, owner/name");
  need(LICENSES.has(app?.license), `license ${JSON.stringify(app?.license)} isn't one Misty may carry`);
  need(typeof app?.version === "string" && VERSION.test(app.version), "version must be one folder name");
  need(typeof app?.tag === "string" && VERSION.test(app.tag), "tag must be the release's tag");
  // Every bundle is served from the registry's own address. A built app is the zip the registry made; any other is a
  // mirror of the maker's own release, whose address (`source`) is kept so the copy can be checked against it.
  if (app?.built) {
    need(/^[0-9a-f]{40}$/.test(app?.commit ?? ""), "a built app names the upstream commit it was built from");
    need(BUILT_LICENSES.has(app?.license), "a built app is MIT, Apache-2.0, MIT OR Apache-2.0, GPL-3.0 or AGPL-3.0");
    need(
      typeof app?.url === "string" &&
        (app.url.startsWith(BUILDS_ORIGIN) || (local && app.url.startsWith("file:///"))) &&
        app.url.endsWith(".zip"),
      "a built app's url is its zip on the registry's own address",
    );
  } else {
    need(
      typeof app?.source === "string" &&
        app.source.startsWith(`https://github.com/${upstream}/releases/download/`) &&
        (app.source.endsWith(".zip") || app.source.endsWith(".war")),
      "source must be the maker's own release asset",
    );
    need(
      typeof app?.url === "string" && app.url === `${BUILDS_ORIGIN}${mirrorName(app?.id, app?.version, app?.sha256)}`,
      "url must be the mirror of the maker's release on the registry's own address, named by its checksum",
    );
  }
  need(typeof app?.sha256 === "string" && SHA256.test(app.sha256), "sha256 must be 64 lowercase hex digits");
  need(Number.isInteger(app?.size) && app.size > 0 && app.size <= MAX_ZIP_BYTES, "size must be the zip's bytes, within the limit");
  need(
    app?.logo !== undefined &&
      mirroredPicture(app, "logo", (url) => typeof url === "string" && url.startsWith(`https://raw.githubusercontent.com/${upstream}/`) && /\.(png|svg|webp)$/.test(url)),
    "logo must be the maker's own icon in their repository",
  );
  need(
    app?.icon_render === undefined || ["theme", "color", "plate-dark", "plate-light"].includes(app.icon_render),
    "icon_render must be theme, color, plate-dark or plate-light",
  );
  need(
    app?.icon_crop === undefined || (typeof app.icon_crop === "number" && app.icon_crop > 0 && app.icon_crop <= 0.4),
    "icon_crop must be the share of each edge cut from the icon at small sizes, above 0 and at most 0.4",
  );
  // Optional pictures for Explore, from the maker's repository at the pinned tag, like the logo.
  const picture = (url) =>
    typeof url === "string" && url.startsWith(`https://raw.githubusercontent.com/${upstream}/`) && /\.(png|jpg|jpeg|webp)$/.test(url);
  need(mirroredPicture(app, "banner", picture), "banner must be a picture in the maker's repository");
  const pictures = (list) => Array.isArray(list) && list.length <= 8 && list.every(picture);
  need(
    app?.screenshots_source === undefined
      ? app?.screenshots === undefined || pictures(app.screenshots)
      : pictures(app.screenshots_source) && Array.isArray(app?.screenshots) &&
          app.screenshots.length === app.screenshots_source.length && app.screenshots.every(isBlobUrl),
    "screenshots must be at most 8 pictures in the maker's repository",
  );
  const manifest = app?.manifest;
  need(manifest && typeof manifest === "object", "needs a manifest");
  if (manifest && typeof manifest === "object") {
    need(typeof manifest.name === "string" && safePath(manifest.entry) && manifest.entry.endsWith(".html"), "manifest needs a name and an html entry");
    need(safePath(manifest.logo), "manifest logo must be a path inside the bundle");
    need(!("id" in manifest) && !("version" in manifest), "manifest leaves out id and version, which the install fills in");
    need(
      Array.isArray(manifest.permissions) && manifest.permissions.every((p) => PERMISSIONS.has(p)) &&
        new Set(manifest.permissions).size === manifest.permissions.length,
      "permissions must be known and listed once",
    );
    need(
      manifest.mcp === undefined || ["frame", "integration", "mcp-apps"].includes(manifest.mcp),
      "manifest mcp must be frame, integration or mcp-apps",
    );
    need(CATEGORIES.has(manifest.category), `manifest category must be one of ${[...CATEGORIES].join(", ")}`);
    need(manifest.local_server === undefined, "local_server is gone: an app's server is one of its packages");
    const asksLocal = Array.isArray(manifest.permissions) && manifest.permissions.includes("local");
    const servers = Array.isArray(app?.packages) && app.packages.length > 0;
    need(asksLocal === servers, "an app asks for local exactly when it has packages, the servers it runs on this computer");
    problems.push(...briefProblems(manifest, app?.id));
  }
  need(app?.server_program === undefined && app?.manifest?.server === undefined, "an app's server is one of its packages");
  need(app?.packages === undefined || (Array.isArray(app.packages) && app.packages.length <= 4), "packages must be a list of at most 4");
  const packageIds = new Set();
  for (const pack of Array.isArray(app?.packages) ? app.packages : []) {
    need(!packageIds.has(pack?.id), `package ${pack?.id} is listed twice`);
    packageIds.add(pack?.id);
    problems.push(...appPackageProblems(pack, app?.id));
  }
  need(Array.isArray(app?.add_copies) && app.add_copies.every((c) => safePath(c?.from) && safePath(c?.to)), "add_copies must be paths inside the bundle");
  need(app?.add_files === undefined || Array.isArray(app.add_files), "add_files must be a list");
  for (const file of Array.isArray(app?.add_files) ? app.add_files : []) {
    need(safePath(file?.path) && file.path.startsWith("misty/") && file.path.endsWith(".js"), "an added file is a script under misty/");
    scriptProblems(file, need, `added ${file?.path ?? "file"}`, { local });
  }
  need(typeof app?.strip_top === "boolean", "strip_top must say whether the release is in one folder");
  need(app?.tests === undefined, "tests are gone: try the app in Misty before its pull request merges");
  return problems;
}

const TOOL_NAME = /^[A-Za-z0-9_.-]{1,64}$/;
const plain = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

const withoutComments = (code: string) =>
  code.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((line) => !line.trimStart().startsWith("//")).join("\n");

const EVALS = [/(?<![\w$])eval\s*\(/, /\bnew\s+Function\s*\(/, /(?<![\w$.])Function\s*\(\s*["'`]/, /\bset(?:Timeout|Interval)\s*\(\s*["'`]/];
const RUN_TYPES = new Set(["", "text/javascript", "application/javascript", "module", "importmap"]);

function inlineScripts(html: string) {
  const page = html.replace(/<!--[\s\S]*?-->/g, "");
  const tags = [...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].filter(([, attributes, body]) => {
    if (/\ssrc\s*=/i.test(attributes)) return false;
    const type = /\stype\s*=\s*["']?([^"'\s>]*)/i.exec(attributes)?.[1]?.toLowerCase() ?? "";
    return RUN_TYPES.has(type) && body.trim() !== "";
  }).length;
  const handlers = /<[a-z][^>]*\son[a-z]+\s*=/i.test(page) || /\bhref\s*=\s*["']?\s*javascript:/i.test(page);
  return { tags, handlers };
}

export function policyProblems(id: string, manifest, { integration, integrationPath, page, pagePath }: { integration?: string; integrationPath?: string; page?: string; pagePath?: string }) {
  const problems = [];
  if (integration !== undefined && !manifest?.eval_scripts && EVALS.some((pattern) => pattern.test(withoutComments(integration)))) {
    problems.push(`${id}: ${integrationPath} runs code from a string (eval, new Function or a string timer), which its page refuses without eval_scripts`);
  }
  if (page !== undefined && !manifest?.inline_scripts) {
    const { tags, handlers } = inlineScripts(page);
    if (tags) problems.push(`${id}: ${pagePath} has ${tags} inline script(s), which its page refuses without inline_scripts`);
    if (handlers) problems.push(`${id}: ${pagePath} has inline event handlers or javascript: links, which its page refuses without inline_scripts`);
  }
  return problems;
}

/** Licenses a speech model may carry: open weights only, never non-commercial or behind an agreement. */
export const MODEL_LICENSES = new Set(["Apache-2.0", "MIT", "CC-BY-4.0", "CC0-1.0", "BSD-3-Clause"]);
/** The model families Misty's speech pipeline runs (sherpa-onnx, `voice_speech` in misty's `src-tauri`). */
export const HEARING_FAMILIES = new Set(["nemo_transducer", "qwen3_asr", "whisper", "moonshine", "omnilingual_ctc"]);
/** Where every speech package comes from: sherpa-onnx's own conversions of the makers' models. */
const MODEL_RELEASES = "https://github.com/k2-fsa/sherpa-onnx/releases/download/";
/** A file in a Hugging Face repository pinned at one full commit, which never changes under its address. */
const HUGGING_FACE = /^https:\/\/huggingface\.co\/[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*\/resolve\/[0-9a-f]{40}\/([^?#]+)$/;
/** The most one speech or model package may be. */
export const MAX_MODEL_BYTES = 2 * 1024 * 1024 * 1024;
const LANGUAGE = /^(?:[a-z]{2,3}|\*)$/;
const FILE_ROLES = /^[a-z][a-z0-9_]{0,31}$/;

const fromHuggingFace = (url) => typeof url === "string" && HUGGING_FACE.test(url) && safePath(HUGGING_FACE.exec(url)[1]);

function packageProblems(entry, need, { huggingFace = false } = {}) {
  onePackageProblems(entry?.package, need, huggingFace);
}

function onePackageProblems(pkg, need, huggingFace) {
  need(pkg && typeof pkg === "object" && !Array.isArray(pkg), "needs its package");
  if (!pkg || typeof pkg !== "object" || Array.isArray(pkg)) return;
  need(
    typeof pkg.url === "string" && (pkg.url.startsWith(MODEL_RELEASES) || (huggingFace && fromHuggingFace(pkg.url))),
    huggingFace
      ? "package url must be a sherpa-onnx release asset or a Hugging Face file pinned at a full commit"
      : "package url must be a sherpa-onnx release asset",
  );
  need(typeof pkg.sha256 === "string" && SHA256.test(pkg.sha256), "package sha256 must be 64 lowercase hex digits");
  need(Number.isInteger(pkg.size) && pkg.size > 0 && pkg.size <= MAX_MODEL_BYTES, "package size must be its bytes, within the limit");
  need(pkg.kind === "tar.bz2" || pkg.kind === "file", "package kind must be tar.bz2 or file");
  need(pkg.kind !== "tar.bz2" || safePath(pkg.folder), "an archive names the folder it unpacks to");
  need(pkg.mirror === undefined || pkg.mirror === `${BLOBS_ORIGIN}${pkg.sha256}`, "package mirror must be its blob, named by its sha256");
}

function filesProblems(entry, need) {
  const files = entry?.files;
  need(files && typeof files === "object" && Object.keys(files).length > 0, "needs its files");
  for (const [role, path] of Object.entries(files ?? {})) {
    need(FILE_ROLES.test(role), `file role ${role} must be a short lowercase name`);
    need(
      typeof path === "string" && path.split(",").every((part) => safePath(part)),
      `file ${role} must be paths inside the package`,
    );
  }
}

/** Problems with one speech entry (`hearing` or `support`), as sentences. */
export function speechProblems(entry, group) {
  const problems = [];
  const need = (ok, text) => ok || problems.push(`speech/${group}/${entry?.id ?? "?"}: ${text}`);
  need(typeof entry?.id === "string" && ID.test(entry.id), "id must be lowercase letters, digits and hyphens");
  need(typeof entry?.name === "string" && entry.name.trim() !== "", "needs a name");
  need(typeof entry?.maker === "string" && entry.maker.trim() !== "", "needs its maker, who is credited");
  need(typeof entry?.source === "string" && entry.source.startsWith("https://"), "needs the maker's page");
  need(MODEL_LICENSES.has(entry?.license), `license ${JSON.stringify(entry?.license)} isn't an open one Misty may carry`);
  need(entry?.license !== "CC-BY-4.0" || (typeof entry?.credit === "string" && entry.credit.length > 0), "a CC BY model names its credit");
  packageProblems(entry, need);
  filesProblems(entry, need);
  if (group === "support") {
    need(entry?.role === "vad", "a support model's role must be vad");
    return problems;
  }
  need(
    Array.isArray(entry?.languages) && entry.languages.length > 0 && entry.languages.every((code) => LANGUAGE.test(code)),
    "languages must be language codes, or * for any",
  );
  need(Number.isInteger(entry?.disk_mb) && entry.disk_mb > 0, "disk_mb must be its size unpacked");
  need(Number.isInteger(entry?.memory_mb) && entry.memory_mb > 0, "memory_mb must be what it takes to run");
  need(group === "hearing", `speech/${group} isn't a kind Misty lists`);
  need(HEARING_FAMILIES.has(entry?.family), `family ${JSON.stringify(entry?.family)} isn't one Misty runs`);
  need(typeof entry?.description === "string" && entry.description.length <= 80, "needs a short description");
  need(typeof entry?.detects_language === "boolean", "detects_language must be true or false");
  need(typeof entry?.words === "boolean", "words must say whether it times each word");
  need([1, 2, 3].includes(entry?.accuracy) && [1, 2, 3].includes(entry?.speed), "accuracy and speed are 1 to 3");
  need(entry?.sample === undefined, "a speech model has no sample");
  return problems;
}

/** How a recipe pools a model's output: averaged over the real tokens, the first token, or the model's pooled output. */
const POOLINGS = new Set(["mean", "first", "pooled"]);
const TEXT_KEYS = new Set(["model", "query_prefix", "passage_prefix", "max_tokens", "pad_to_max", "attend_padding", "output", "pooling"]);
const PICTURE_KEYS = new Set(["model", "input", "output", "pooling", "size", "mean", "std"]);
const SPEECH_KEYS = new Set(["prefill", "decode", "predictor", "codec", "rate", "max_frames", "temperature", "top_k", "repetition_penalty", "voices", "languages"]);
const VOICE_KEYS = new Set(["key", "speaker", "name", "gender", "language"]);
/** The files a voice model's tables and configs are read from, besides the four it runs. */
const SPEECH_ROLES = ["config", "speakers", "vocab", "merges", "codes", "text_embedding", "text_projection_1_weight", "text_projection_1_bias", "text_projection_2_weight", "text_projection_2_bias"];
const isTriple = (value, positive) =>
  Array.isArray(value) && value.length === 3 && value.every((one) => typeof one === "number" && (!positive || one > 0));

/**
 * Problems with a model's `recipe`, which tells Misty's worker (misty's `src-tauri/features/models/runtime`, run in `misty-agents worker`) how to run
 * it, so a new model needs no new Misty: `text` (which file, query and passage prefixes, most tokens, padding, which
 * output and how to pool it), `picture` (which file, input and output names, pooling, and size, mean and std when its
 * `preprocessor` doesn't say), `label`, the phrase a picture's labels are written into (`{}` for the label), and
 * `speech`, a voice model's talker, code predictor and codec decoder, how it samples, its voices (each kept under a
 * `key` an agent saves) and the language each language code is spoken in.
 */
function recipeProblems(recipe, files, tasks, need) {
  const shaped = recipe && typeof recipe === "object" && !Array.isArray(recipe);
  need(shaped, "needs its recipe");
  if (!shaped) return;
  need(
    Object.keys(recipe).every((key) => ["text", "picture", "label", "caption", "speech"].includes(key)),
    "a recipe holds only text, picture, label, caption and speech",
  );
  const roles = new Set(Object.keys(files ?? {}));
  const text = recipe.text;
  if (text !== undefined) {
    need(Object.keys(text).every((key) => TEXT_KEYS.has(key)), `recipe.text holds only ${[...TEXT_KEYS].join(", ")}`);
    need(roles.has(text.model ?? "model"), "recipe.text.model must name one of its files' roles");
    need(text.max_tokens === undefined || (Number.isInteger(text.max_tokens) && text.max_tokens > 0 && text.max_tokens <= 8192), "recipe.text.max_tokens is 1 to 8192");
    need(text.pooling === undefined || POOLINGS.has(text.pooling), "recipe.text.pooling is mean, first or pooled");
    for (const key of ["query_prefix", "passage_prefix", "output"]) {
      need(text[key] === undefined || typeof text[key] === "string", `recipe.text.${key} is text`);
    }
    for (const key of ["pad_to_max", "attend_padding"]) {
      need(text[key] === undefined || typeof text[key] === "boolean", `recipe.text.${key} is true or false`);
    }
  }
  const picture = recipe.picture;
  if (picture !== undefined) {
    need(Object.keys(picture).every((key) => PICTURE_KEYS.has(key)), `recipe.picture holds only ${[...PICTURE_KEYS].join(", ")}`);
    need(roles.has(picture.model ?? "model"), "recipe.picture.model must name one of its files' roles");
    need(picture.pooling === undefined || POOLINGS.has(picture.pooling), "recipe.picture.pooling is mean, first or pooled");
    need(picture.size === undefined || (Number.isInteger(picture.size) && picture.size >= 16 && picture.size <= 1024), "recipe.picture.size is 16 to 1024");
    need(picture.mean === undefined || isTriple(picture.mean, false), "recipe.picture.mean is three numbers");
    need(picture.std === undefined || isTriple(picture.std, true), "recipe.picture.std is three numbers above 0");
  }
  need(recipe.label === undefined || (typeof recipe.label === "string" && recipe.label.includes("{}")), "recipe.label holds {} where the label goes");
  const has = (task) => Array.isArray(tasks) && tasks.includes(task);
  need(has("embed-text") === (text !== undefined), "a model embeds text exactly when its recipe has text");
  need(has("embed-picture") === (picture !== undefined), "a model embeds pictures exactly when its recipe has picture");
  need(has("label") === (recipe.label !== undefined), "a model labels pictures exactly when its recipe has a label");
  need(has("caption") === (recipe.caption !== undefined), "a model describes pictures exactly when its recipe has caption");
  const caption = recipe.caption;
  if (caption !== undefined) {
    need(caption && typeof caption === "object", "recipe.caption is an object");
    for (const role of ["encoder", "decoder"]) {
      need(files && typeof files[caption?.[role] ?? role] === "string", `recipe.caption.${role} must name one of its files' roles`);
    }
  }
  if (recipe.caption !== undefined) {
    need(Number.isInteger(recipe.caption.start_token) && Number.isInteger(recipe.caption.end_token), "recipe.caption names its start_token and end_token");
  }
  need(recipe.label === undefined || (text !== undefined && picture !== undefined), "labels need both text and picture in the recipe");
  need(has("speak") === (recipe.speech !== undefined), "a model speaks exactly when its recipe has speech");
  const speech = recipe.speech;
  if (speech !== undefined) {
    need(Object.keys(recipe).length === 1, "a voice model's recipe holds only speech");
    need(speech && typeof speech === "object" && Object.keys(speech).every((key) => SPEECH_KEYS.has(key)), `recipe.speech holds only ${[...SPEECH_KEYS].join(", ")}`);
    for (const role of ["prefill", "decode", "predictor", "codec"]) {
      need(roles.has(speech?.[role] ?? role), `recipe.speech.${role} must name one of its files' roles`);
    }
    const voices = Array.isArray(speech?.voices) ? speech.voices : [];
    need(voices.length > 0, "recipe.speech lists its voices");
    need(
      voices.every((voice) => voice && Object.keys(voice).every((key) => VOICE_KEYS.has(key)) && ["key", "speaker", "name"].every((key) => typeof voice[key] === "string" && voice[key] !== "")),
      "each voice has its key, speaker and name",
    );
    need(new Set(voices.map((voice) => voice?.key)).size === voices.length, "each voice has a key of its own");
    need(
      speech?.languages === undefined || Object.entries(speech.languages).every(([code, name]) => LANGUAGE.test(code) && typeof name === "string"),
      "recipe.speech.languages maps language codes to the model's names for them",
    );
  }
}
/** What a text or picture model is used for: search by meaning, photo search, and naming what a picture shows. */
export const MODEL_TASKS = new Set(["embed-text", "embed-picture", "label", "caption", "speak"]);
/** The kinds of model Misty lists, each by the task that makes it that kind. */
export const MODEL_GROUPS = { text: "embed-text", picture: "embed-picture", captions: "caption", voice: "speak" };
/** The licenses a text or picture model may carry, of those a speech model may. */
const ONE_MODEL_LICENSES = new Set([...MODEL_LICENSES].filter((license) => license === "MIT" || license === "Apache-2.0"));
const fileName = (url) => (typeof url === "string" ? url.split("/").pop() : undefined);

/**
 * Problems with one optional on-device model (`text` or `picture`), as sentences. Its package is one file, one
 * archive, or a list of files (a Hugging Face repository's at one commit); each of its `files` is a path inside the
 * archive, or the name of one of the files. Every model names its `model`, `tokenizer` and `config`; a picture model
 * also its `text_model`, which embeds what is searched for in the pictures' space.
 */
export function modelProblems(entry, group) {
  const problems = [];
  const need = (ok, text) => ok || problems.push(`models/${group}/${entry?.id ?? "?"}: ${text}`);
  need(group in MODEL_GROUPS, `models/${group} isn't a kind Misty lists`);
  need(typeof entry?.id === "string" && ID.test(entry.id), "id must be lowercase letters, digits and hyphens");
  need(typeof entry?.name === "string" && entry.name.trim() !== "", "needs a name");
  need(typeof entry?.maker === "string" && entry.maker.trim() !== "", "needs its maker, who is credited");
  need(typeof entry?.source === "string" && entry.source.startsWith("https://"), "needs the maker's page");
  need(
    typeof entry?.license === "string" && entry.license.split(" AND ").every((one) => ONE_MODEL_LICENSES.has(one)),
    `license ${JSON.stringify(entry?.license)} isn't an open one Misty may carry`,
  );
  need(entry?.family === undefined, "a text or picture model has a recipe, not a family");
  recipeProblems(entry?.recipe, entry?.files, entry?.tasks, need);
  need(
    Array.isArray(entry?.tasks) && entry.tasks.length > 0 && entry.tasks.every((task) => MODEL_TASKS.has(task)) &&
      new Set(entry.tasks).size === entry.tasks.length,
    "tasks must be embed-text, embed-picture, label, caption or speak, each once",
  );
  need(
    !Array.isArray(entry?.tasks) || entry.tasks.includes(MODEL_GROUPS[group]),
    `a ${group} model does ${MODEL_GROUPS[group]}`,
  );
  const pkg = entry?.package;
  if (Array.isArray(pkg)) {
    need(pkg.length > 0, "needs its package");
    for (const one of pkg) {
      onePackageProblems(one, need, true);
      need(one?.kind === "file", "a list of packages is a list of files");
    }
    const names = pkg.map((one) => fileName(one?.url));
    need(new Set(names).size === names.length, "each file in the package has a name of its own");
    const used = new Set(Object.values(entry?.files ?? {}));
    for (const [role, path] of Object.entries(entry?.files ?? {})) {
      need(names.includes(path), `file ${role} must name one of the package's files`);
    }
    need(names.every((name) => used.has(name)), "every file in the package is one of its files");
  } else {
    packageProblems(entry, need, { huggingFace: true });
    if (pkg?.kind === "file") {
      need(Object.values(entry?.files ?? {}).every((path) => path === fileName(pkg.url)), "a one-file package's files name that file");
    }
  }
  filesProblems(entry, need);
  const files = entry?.files ?? {};
  const recipe = entry?.recipe ?? {};
  const runs = [
    ...[recipe.text, recipe.picture].filter(Boolean).map((part) => part.model ?? "model"),
    ...(recipe.caption ? [recipe.caption.encoder ?? "encoder", recipe.caption.decoder ?? "decoder"] : []),
    ...(recipe.speech ? ["prefill", "decode", "predictor", "codec"].map((role) => recipe.speech[role] ?? role) : []),
  ];
  if (recipe.speech) {
    const tables = Array.from({ length: 15 }, (_, group) => `predictor_codes_${group}`);
    for (const role of [...SPEECH_ROLES, ...tables]) {
      need(typeof files[role] === "string", `needs its ${role} file`);
    }
  }
  const configured = recipe.text || recipe.picture || recipe.caption;
  const tokenized = recipe.text || recipe.caption;
  for (const role of [...(configured ? ["config"] : []), ...(tokenized ? ["tokenizer"] : []), ...runs]) {
    need(typeof files[role] === "string", `needs its ${role} file`);
  }
  for (const role of runs) {
    need(typeof files[role] !== "string" || files[role].endsWith(".onnx"), `its ${role} is an .onnx file`);
  }
  need(
    group === "captions" || group === "voice" || (Number.isInteger(entry?.dimensions) && entry.dimensions > 0),
    "dimensions must be the length of what it embeds",
  );
  need(
    Array.isArray(entry?.languages) && entry.languages.length > 0 && entry.languages.every((code) => LANGUAGE.test(code)),
    "languages must be language codes, or * for any",
  );
  need(Number.isInteger(entry?.disk_mb) && entry.disk_mb > 0, "disk_mb must be its size unpacked");
  need(Number.isInteger(entry?.memory_mb) && entry.memory_mb > 0, "memory_mb must be what it takes to run");
  need(typeof entry?.description === "string" && entry.description.length > 0 && entry.description.length <= 80, "needs a short description");
  return problems;
}

export const ENGINE_ROUTES = new Set(["maker-build", "npm", "script", "none"]);
const NPM = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;

/** Problems with one engine entry: how Misty installs it and where it comes from, nothing else. */
export function engineProblems(entry) {
  const problems = [];
  const need = (ok, text) => ok || problems.push(`engines/${entry?.id ?? "?"}: ${text}`);
  need(typeof entry?.id === "string" && ID.test(entry.id), "id must be lowercase letters, digits and hyphens");
  need(typeof entry?.name === "string" && entry.name.trim() !== "", "needs a name");
  need(entry?.maker === undefined || (typeof entry.maker === "string" && entry.maker.trim() !== ""), "maker must be a name");
  need(entry?.source === undefined || (typeof entry.source === "string" && entry.source.startsWith("https://")), "source must be an https page");
  const install = entry?.install;
  need(install && ENGINE_ROUTES.has(install.route), "install.route must be maker-build, npm, script or none");
  need(install?.npm === undefined || NPM.test(install.npm), "install.npm must be an npm package name");
  need(install?.route !== "npm" || typeof install?.npm === "string", "an npm engine names its package");
  need(install?.windows === undefined || install.windows === "npm", "install.windows may only say npm");
  const allowed = new Set(["id", "name", "maker", "source", "install"]);
  need(Object.keys(entry ?? {}).every((key) => allowed.has(key)), "an engine entry says only how it installs and where it comes from");
  return problems;
}

/** The platforms a tool may have a build for: the ones Misty runs on, Windows included. */
export const TOOL_PLATFORMS = new Set([...PLATFORMS, "windows-x86_64", "windows-aarch64"]);
/** The most one tool's release asset may be. */
export const MAX_TOOL_BYTES = 256 * 1024 * 1024;
const GITHUB_REPO = /^https:\/\/github\.com\/[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * Problems with one tool entry: a command-line program Misty runs for the person (the GitHub CLI, Git on Windows),
 * pinned to one release of its maker with a build per platform, each the maker's own `.zip` or `.tar.gz`
 * release asset with its sha256 and size, and `bin`, the program's path inside it, or the program itself as the
 * release asset, with `bin` its file name.
 */
export function toolProblems(entry) {
  const problems = [];
  const need = (ok, text) => ok || problems.push(`tools/${entry?.id ?? "?"}: ${text}`);
  need(typeof entry?.id === "string" && ID.test(entry.id), "id must be lowercase letters, digits and hyphens");
  need(typeof entry?.name === "string" && entry.name.trim() !== "", "needs a name");
  need(typeof entry?.maker === "string" && entry.maker.trim() !== "", "needs its maker, who is credited");
  need(typeof entry?.source === "string" && GITHUB_REPO.test(entry.source), "source must be the maker's GitHub repository");
  need(LICENSES.has(entry?.license), `license ${JSON.stringify(entry?.license)} isn't an open one Misty may carry`);
  need(entry?.description === undefined || (typeof entry.description === "string" && entry.description.length <= 300), "description must be a short line");
  need(typeof entry?.version === "string" && VERSION.test(entry.version), "version must be the release it is pinned to");
  buildProblems(entry, TOOL_PLATFORMS, need);
  const allowed = new Set(["id", "name", "maker", "source", "license", "description", "version", "platforms"]);
  need(Object.keys(entry ?? {}).every((key) => allowed.has(key)), "a tool entry says only what it is, its release and its builds");
  return problems;
}

/**
 * Problems with the builds of a tool or an app's package: one per platform, each the maker's own `.zip` or `.tar.gz`
 * release asset with its sha256 and size, and `bin`, the program's path inside it, or the program itself as the
 * release asset, with `bin` its file name.
 */
function buildProblems(entry, platforms, need) {
  const builds = Object.entries(entry?.platforms ?? {});
  need(builds.length > 0, "needs a build for at least one platform");
  for (const [platform, build] of builds as [string, any][]) {
    need(platforms.has(platform), `platform ${platform} isn't one Misty runs on`);
    need(
      typeof build?.url === "string" &&
        typeof entry?.source === "string" &&
        build.url.startsWith(`${entry.source}/releases/download/`) &&
        (build.url.endsWith(".zip") || build.url.endsWith(".tar.gz") || build.url.split("/").pop() === build.bin),
      `${platform} must be the maker's own .zip or .tar.gz release asset, or the program itself named as its bin`,
    );
    need(
      !platform.startsWith("linux-") ||
        (typeof build?.url === "string" && (build.url.endsWith(".tar.gz") || build.url.split("/").pop() === build.bin)),
      `${platform} must be a .tar.gz, which Linux's own tar unpacks, or the program itself`,
    );
    need(typeof build?.sha256 === "string" && SHA256.test(build.sha256), `${platform} sha256 must be 64 lowercase hex digits`);
    need(Number.isInteger(build?.size) && build.size > 0 && build.size <= MAX_TOOL_BYTES, `${platform} size must be its bytes, within the limit`);
    need(safePath(build?.bin), `${platform} bin must be the program's path inside the archive`);
    need(!platform.startsWith("windows-") || (typeof build?.bin === "string" && build.bin.endsWith(".exe")), `${platform} bin must be an .exe`);
    need(Object.keys(build ?? {}).every((key) => ["url", "sha256", "size", "bin"].includes(key)), `${platform} says only its url, sha256, size and bin`);
  }
}

/** The platforms an app's package may have a build for: the ones Misty's desktop app runs on. */
export const PACKAGE_PLATFORMS = new Set(["macos-aarch64", "macos-x86_64", "windows-x86_64", "windows-aarch64"]);
const PORT_NAME = /^[a-z][a-z0-9-]{0,31}$/;
const CONFIG_KEY = /^[a-z][a-z0-9_]{0,63}$/;

/**
 * The placeholders a server's arguments, environment and config may use, which Misty fills in as it starts the
 * server: `{data}` its own data folder, `{origins}` the app's page origins, `{port.<name>}` each port it was given.
 */
function placeholdersProblems(value, ports) {
  const wrong = [];
  for (const [, name] of String(value).matchAll(/\{([^}]*)\}/g)) {
    const port = name.startsWith("port.") ? name.slice("port.".length) : null;
    if (name !== "data" && name !== "origins" && !(port !== null && ports.has(port))) wrong.push(name);
  }
  return wrong;
}

/**
 * Problems with one of an app's packages: a server program the app needs on this computer, pinned to one release of
 * its maker with a build per platform, as a tool is. Misty installs it with the app and starts it when the app's page
 * opens. `server.ports` are the ports it asks for by name; Misty gives it each one when it's free, or another, and
 * passes the ports it gave through `args`, `env` and `config` (keys it sets in the server's own TOML file in its data
 * folder). `ready` is how the line the server prints once it listens begins.
 */
export function appPackageProblems(pack, appId) {
  const problems = [];
  const need = (ok, text) => ok || problems.push(`${appId ?? "?"}: package ${pack?.id ?? "?"}: ${text}`);
  need(typeof pack?.id === "string" && ID.test(pack.id), "id must be lowercase letters, digits and hyphens");
  need(typeof pack?.name === "string" && pack.name.trim() !== "" && pack.name.length <= 64, "needs a name");
  need(typeof pack?.maker === "string" && pack.maker.trim() !== "", "needs its maker, who is credited");
  need(typeof pack?.source === "string" && GITHUB_REPO.test(pack.source), "source must be the maker's GitHub repository");
  need(LICENSES.has(pack?.license), `license ${JSON.stringify(pack?.license)} isn't an open one Misty may carry`);
  need(typeof pack?.version === "string" && VERSION.test(pack.version), "version must be the release it is pinned to");
  buildProblems(pack, PACKAGE_PLATFORMS, need);
  const server = pack?.server;
  need(plain(server), "needs its server: its ports, how it starts and when it is ready");
  if (plain(server)) {
    const ports = Object.entries(plain(server.ports) ? server.ports : {});
    need(ports.length > 0 && ports.length <= 8, "server.ports names between 1 and 8 ports");
    for (const [name, port] of ports) {
      need(PORT_NAME.test(name), `port name ${name} must be lowercase letters, digits and hyphens`);
      need(Number.isInteger(port) && port >= 1024 && port <= 65535, `port ${name} must be 1024 or above`);
    }
    const names = new Set(ports.map(([name]) => name));
    const filled = (value, what) => {
      need(typeof value === "string" && value.length <= 512, `${what} must be a short string`);
      const wrong = placeholdersProblems(value, names);
      need(wrong.length === 0, `${what} uses ${wrong.join(", ")}, which Misty doesn't fill in`);
    };
    need(server.args === undefined || (Array.isArray(server.args) && server.args.length <= 32), "server.args must be a list");
    (Array.isArray(server.args) ? server.args : []).forEach((arg, index) => filled(arg, `server.args[${index}]`));
    need(server.env === undefined || plain(server.env), "server.env must map names to values");
    for (const [name, value] of Object.entries(plain(server.env) ? server.env : {})) {
      need(ENV_NAME.test(name), `server.env ${name} must be an environment variable's name`);
      filled(value, `server.env ${name}`);
    }
    const config = server.config;
    need(
      config === undefined ||
        (plain(config) && Object.keys(config).every((key) => key === "file" || key === "set") &&
          typeof config.file === "string" && /^[A-Za-z0-9_.-]+\.toml$/.test(config.file) && plain(config.set)),
      "server.config names a TOML file in the server's data folder and the keys Misty sets in it",
    );
    for (const [key, value] of Object.entries(plain(config?.set) ? config.set : {})) {
      need(CONFIG_KEY.test(key), `server.config key ${key} must be a plain TOML key`);
      filled(value, `server.config ${key}`);
    }
    need(typeof server.ready === "string" && server.ready.trim() !== "" && server.ready.length <= 64, "server.ready is how the line it prints once it listens begins");
    need(
      Object.keys(server).every((key) => ["ports", "args", "env", "config", "ready"].includes(key)),
      "server says only its ports, args, env, config and ready",
    );
  }
  const allowed = new Set(["id", "name", "maker", "source", "license", "version", "platforms", "server"]);
  need(Object.keys(pack ?? {}).every((key) => allowed.has(key)), "a package says only what it is, its release, its builds and its server");
  return problems;
}

const MARKER = /^(?:\*\.[A-Za-z0-9][A-Za-z0-9._-]{0,31}|[A-Za-z0-9][A-Za-z0-9._ -]{0,63})\/?$/;

/**
 * Problems with one ignore template: the lines Misty offers to add to a folder's .mistyignore when the folder holds
 * one of its markers (a file's name, `*.ext` for any name ending so, a trailing `/` for a folder).
 */
export function ignoreProblems(entry) {
  const problems = [];
  const need = (ok, text) => ok || problems.push(`ignore/${entry?.id ?? "?"}: ${text}`);
  need(typeof entry?.id === "string" && ID.test(entry.id), "id must be lowercase letters, digits and hyphens");
  need(typeof entry?.name === "string" && entry.name.trim() !== "" && entry.name.length <= 40, "needs a short name");
  need(
    Array.isArray(entry?.markers) && entry.markers.length > 0 && entry.markers.length <= 16 &&
      entry.markers.every((marker) => typeof marker === "string" && MARKER.test(marker)),
    "markers must be a few file or folder names, or *.ext",
  );
  need(
    Array.isArray(entry?.rules) && entry.rules.length > 0 && entry.rules.length <= 100 &&
      entry.rules.every(
        (rule) =>
          typeof rule === "string" && rule.trim() === rule && rule !== "" && rule.length <= 200 &&
          !/[\r\n]/.test(rule) && !rule.startsWith("#") && !rule.startsWith("!"),
      ),
    "rules must be .gitignore lines that leave things out, one per entry",
  );
  need(new Set(entry?.rules ?? []).size === (entry?.rules ?? []).length, "a rule is listed twice");
  const allowed = new Set(["id", "name", "markers", "rules"]);
  need(Object.keys(entry ?? {}).every((key) => allowed.has(key)), "an ignore template says only its name, markers and rules");
  return problems;
}

/** Where a listing comes from: a folder or file of a public repository, at one full commit. */
function sourceProblems(source, need, what) {
  need(source && typeof source === "object", `${what} needs its source`);
  if (!source || typeof source !== "object") return;
  need(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(source.repo ?? ""), `${what} repo must be the maker's repository, owner/name`);
  need(/^[0-9a-f]{40}$/.test(source.commit ?? ""), `${what} commit must be the full commit it is pinned to`);
  need(source.path === "." || safePath(source.path), `${what} path must be a path inside the repository, or . for its top`);
  need(Object.keys(source).every((key) => ["repo", "commit", "path"].includes(key)), `${what} says only its repo, commit and path`);
}

const REGISTRY_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * What every listing says, whatever its kind: who made it, what it is, how it is filed and where it came from, the
 * other places the same thing was found, and its `rank`, how it sorts among its kind (its repository's stars). A
 * listing of files comes from a maker's repository at a commit (`source`, with its `license`); an MCP server is picked
 * by hand and carries no license, since nothing of it is copied. `extra` names what a kind adds.
 */
function listingProblems(entry, folder: string, from: "repo" | "hand", extra: string[]) {
  const problems: string[] = [];
  const need = (ok, text) => ok || problems.push(`${folder}/${entry?.id ?? "?"}: ${text}`);
  need(typeof entry?.id === "string" && ID.test(entry.id), "id must be lowercase letters, digits and hyphens");
  need(typeof entry?.name === "string" && entry.name.trim() !== "" && entry.name.length <= 80, "needs a short name");
  need(typeof entry?.description === "string" && entry.description.trim() !== "" && entry.description.length <= 200, "needs a short description");
  need(typeof entry?.maker === "string" && entry.maker.trim() !== "", "needs its maker, who is credited");
  need(CATEGORY_IDS.has(entry?.category), "category must be one of the registry's categories");
  need(entry?.digest === undefined || /^[0-9a-f]{32}$/.test(entry.digest), "digest must be 32 lowercase hex digits");
  need(entry?.rank === undefined || (Number.isInteger(entry.rank) && entry.rank >= 0), "rank must be a count, such as its repository's stars");
  const same = (other) =>
    /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(other?.repo ?? "") && (other?.path === "." || safePath(other?.path));
  need(
    entry?.also === undefined || (Array.isArray(entry.also) && entry.also.length <= MOST_ALSO && entry.also.every(same)),
    "also must name the other places with the same thing",
  );
  // What the index adds to a listing: its bundle, exactly what it is at its pinned commit, and its maker's face, both
  // blobs on the registry (`scripts/bundle.ts`, `scripts/mirror_images.ts`).
  need(entry?.avatar === undefined || isBlobUrl(entry.avatar), "avatar must be a blob on the registry");
  if (entry?.bundle !== undefined) {
    need(from === "repo", "only a listing of files from a repository has a bundle");
    blobProblems(entry.bundle, need, "bundle", MAX_BUNDLE_BYTES);
  }
  const allowed = ["id", "name", "description", "maker", "category", "digest", "also", "rank", "avatar", "bundle", ...extra];
  if (from === "repo") {
    allowed.push("license", "source");
    need(LICENSES.has(entry?.license), `license ${JSON.stringify(entry?.license)} isn't one Misty may carry`);
    sourceProblems(entry?.source, need, "source");
  }
  need(Object.keys(entry ?? {}).every((key) => allowed.includes(key)), `a ${folder} entry says only ${allowed.join(", ")}`);
  return { problems, need };
}

/** A skill (`skills/<id>.json`): a folder holding a `SKILL.md`, pinned in its maker's repository; nothing of it is kept here. */
export function skillProblems(entry) {
  return listingProblems(entry, "skills", "repo", []).problems;
}

/**
 * A plugin (`plugins/<id>.json`): a bundle in a marketplace of its maker's repository, pinned at one commit. It says
 * what it brings (`includes`) so a person can tell a plugin of skills from one of agents, commands or tools.
 */
export function pluginProblems(entry) {
  const { problems, need } = listingProblems(entry, "plugins", "repo", ["includes"]);
  const includes = entry?.includes;
  need(includes && typeof includes === "object", "needs what it includes");
  if (includes && typeof includes === "object") {
    for (const key of ["skills", "agents", "commands"]) need(Number.isInteger(includes[key]) && includes[key] >= 0, `includes.${key} must be a count`);
    for (const key of ["hooks", "mcp"]) need(typeof includes[key] === "boolean", `includes.${key} must say whether it has them`);
    need(Object.keys(includes).every((key) => ["skills", "agents", "commands", "hooks", "mcp"].includes(key)), "includes says only skills, agents, commands, hooks and mcp");
    need(includes.skills > 0 || includes.agents > 0 || includes.commands > 0 || includes.hooks === true || includes.mcp === true, "a plugin brings at least one skill, agent, command, hook or MCP server");
  }
  return problems;
}

const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
/** The package kinds Misty runs a server from, in the order it prefers them: npx, uvx, then a container. */
export const PACKAGE_TYPES = ["npm", "pypi", "oci"];

/**
 * An MCP server (`mcps/<id>.json`), picked by hand: only big names are listed, and anyone may ask for one by pull
 * request (`npm run add:mcp`). It is reached at its maker's https address (`remote`, signed in to the way Misty's own
 * sign-in offers), run from a package its maker published at an exact version (`package`, with the variables it asks
 * for in `env`), or both. `registry` names it in the MCP registry, where its versions come from.
 */
export function mcpProblems(entry) {
  const { problems, need } = listingProblems(entry, "mcps", "hand", ["homepage", "remote", "package", "env", "registry"]);
  need(entry?.remote !== undefined || entry?.package !== undefined, "an MCP server is reached at an address (remote), run from a package, or both");
  need(entry?.homepage === undefined || (typeof entry.homepage === "string" && /^https:\/\/\S+$/.test(entry.homepage)), "homepage must be the maker's https page");
  if (entry?.remote !== undefined) {
    need(
      typeof entry.remote?.url === "string" && /^https:\/\/[^\s{}]+$/.test(entry.remote.url) && entry.remote.url.length <= 300 && Object.keys(entry.remote).length === 1,
      "remote says only its url, the server's https address",
    );
  }
  const pkg = entry?.package;
  if (pkg !== undefined) {
    need(pkg && typeof pkg === "object", "package must be an object");
    need(PACKAGE_TYPES.includes(pkg?.type), "package.type must be npm, pypi or oci, the kinds Misty runs");
    need(typeof pkg?.identifier === "string" && pkg.identifier.length > 0 && pkg.identifier.length <= 200 && !/\s/.test(pkg.identifier), "package.identifier must be the package's name");
    need(typeof pkg?.version === "string" && VERSION.test(pkg.version), "package.version must be one version");
    need(
      pkg?.args === undefined ||
        (Array.isArray(pkg.args) && pkg.args.length <= 32 && pkg.args.every((one) => typeof one === "string" && one.length > 0 && one.length <= 200 && !/[\n\r\0]/.test(one))),
      "package.args must be the arguments the server starts with, each one plain text",
    );
    need(Object.keys(pkg ?? {}).every((key) => ["type", "identifier", "version", "args"].includes(key)), "package says only its type, identifier, version and args");
  }
  need(
    entry?.env === undefined ||
      (Array.isArray(entry.env) && entry.env.length <= 16 &&
        entry.env.every(
          (one) =>
            ENV_NAME.test(one?.name ?? "") && typeof one?.secret === "boolean" && typeof one?.required === "boolean" &&
            Object.keys(one).every((key) => ["name", "secret", "required"].includes(key)),
        )),
    "env must list the variables it asks for, each with its name and whether it is secret and required",
  );
  if (entry?.registry !== undefined) {
    need(REGISTRY_NAME.test(entry.registry?.name ?? ""), "registry.name must be the server's name in the MCP registry");
    need(Object.keys(entry.registry ?? {}).every((key) => key === "name"), "registry says only its name");
  }
  return problems;
}

/**
 * A source (`sources/<id>.json`): a public repository the crawl reads plugins and skills from.
 * Everything it finds is pinned to the commit it was read at.
 */
export function sourceConfigProblems(entry) {
  const problems: string[] = [];
  const need = (ok, text) => ok || problems.push(`sources/${entry?.id ?? "?"}: ${text}`);
  need(typeof entry?.id === "string" && ID.test(entry.id) && entry.id.length <= 32, "id must be lowercase letters, digits and hyphens, short enough to lead an entry's id");
  need(typeof entry?.name === "string" && entry.name.trim() !== "" && entry.name.length <= 60, "needs a short name");
  need(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(entry?.repo ?? ""), "repo must be the maker's repository, owner/name");
  need(entry?.maker === undefined || (typeof entry.maker === "string" && entry.maker.trim() !== ""), "maker must be a name");
  need(entry?.ref === undefined || /^[A-Za-z0-9._\/-]{1,100}$/.test(entry.ref), "ref must be a branch or tag name");
  need(entry?.limit === undefined || (Number.isInteger(entry.limit) && entry.limit >= 1 && entry.limit <= 1000), "limit is 1 to 1000");
  need(entry?.priority === undefined || (Number.isInteger(entry.priority) && entry.priority >= 1 && entry.priority <= 1000), "priority is 1 to 1000, the lowest winning when two sources list the same thing");
  need(entry?.skills !== undefined || entry?.plugins !== undefined, "a source holds plugins, skills or both");
  for (const kind of ["skills", "plugins"]) {
    const part = entry?.[kind];
    if (part === undefined) continue;
    need(part && typeof part === "object" && !Array.isArray(part), `${kind} must be an object`);
    if (!part || typeof part !== "object") continue;
    const allowed = kind === "skills" ? ["paths"] : ["index"];
    need(Object.keys(part).every((key) => allowed.includes(key)), `${kind} says only ${allowed.join(", ")}`);
    need(
      part.paths === undefined || (Array.isArray(part.paths) && part.paths.length <= 32 && part.paths.every(safePath)),
      `${kind}.paths must be folders inside the repository`,
    );
    need(part.index === undefined || safePath(part.index), "plugins.index must be the marketplace file inside the repository");
    need(kind !== "plugins" || part.index !== undefined, "plugins.index names the marketplace file, usually .claude-plugin/marketplace.json");
  }
  need(
    Object.keys(entry ?? {}).every((key) => ["id", "name", "repo", "maker", "ref", "limit", "priority", "skills", "plugins"].includes(key)),
    "a source says only its name, repo, maker, ref, limit, priority and what it holds",
  );
  return problems;
}
