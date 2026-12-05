import { connect } from "@misty/sdk";
import type { PageTool } from "@misty/sdk";

interface ToolRoute {
  path: string;
  meta?: Record<string, unknown>;
}

interface Router {
  getRoutes(): ToolRoute[];
  push(path: string): Promise<unknown>;
  isReady(): Promise<void>;
  currentRoute: { value: { path: string; meta?: Record<string, unknown> } };
}

interface VueApp {
  config: { globalProperties: { $router?: Router } };
}

type ToolInfo = Omit<PageTool, "execute">;

interface ToolsWindow {
  mistyIntegration?: { tools: ToolInfo[]; call: (name: string, args: unknown) => unknown };
}

interface ModelContext {
  registerTool?(tool: PageTool): Promise<void>;
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: Error): void;
}

interface FoundTool {
  path: string;
  name: string;
  description: string;
}

interface Field {
  index: number;
  label: string;
  value: string;
  readonly: boolean;
  multiline: boolean;
}

type TextField = HTMLInputElement | HTMLTextAreaElement;

const MAX_READ = 20000;
const OPEN_WAIT = 5000;
const TEXT_TYPES = new Set(["", "text", "number", "password", "email", "url", "search", "tel"]);

function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => {};
  let reject: (error: Error) => void = () => {};
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  promise.catch(() => {});
  return { promise, resolve, reject };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

const routerReady = deferred<Router>();
let router: Router | null = null;

window.addEventListener("load", () => {
  const root = document.getElementById("app") as (HTMLElement & { __vue_app__?: VueApp }) | null;
  const found = root?.__vue_app__?.config.globalProperties.$router;
  if (!found || typeof found.getRoutes !== "function") {
    routerReady.reject(new Error("IT-Tools didn't start."));
    return;
  }
  found.isReady().then(
    () => routerReady.resolve(found),
    () => routerReady.reject(new Error("IT-Tools didn't start.")),
  );
});

void routerReady.promise.then((found) => {
  router = found;
});

function needRouter(): Router {
  if (!router) throw new Error("IT-Tools is still starting. Try again in a moment.");
  return router;
}

function toolRoutes(current: Router): ToolRoute[] {
  return current.getRoutes().filter((route) => record(route.meta).isTool === true);
}

function describe(route: ToolRoute): FoundTool {
  const meta = record(route.meta);
  return { path: route.path, name: String(meta.name ?? route.path), description: String(meta.description ?? "") };
}

function findTools(search: unknown): FoundTool[] {
  const words = typeof search === "string" ? search.toLowerCase().split(/\s+/).filter(Boolean) : [];
  return toolRoutes(needRouter())
    .filter((route) => {
      if (!words.length) return true;
      const meta = record(route.meta);
      const keywords = Array.isArray(meta.keywords) ? (meta.keywords as unknown[]).join(" ") : "";
      const haystack = [route.path, meta.name, meta.description, keywords].join(" ").toLowerCase();
      return words.every((word) => haystack.indexOf(word) >= 0);
    })
    .slice(0, 50)
    .map(describe);
}

function content(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".tool-content");
}

function contentShown(): Promise<void> {
  return new Promise((resolve) => {
    const shown = () => (content()?.querySelector("input, textarea, button, pre, canvas") ? true : false);
    if (shown()) {
      resolve();
      return;
    }
    const watcher = new MutationObserver(() => {
      if (!shown()) return;
      watcher.disconnect();
      clearTimeout(limit);
      resolve();
    });
    const limit = setTimeout(() => {
      watcher.disconnect();
      resolve();
    }, OPEN_WAIT);
    watcher.observe(document.body, { childList: true, subtree: true });
  });
}

async function openTool(path: unknown): Promise<FoundTool> {
  const current = needRouter();
  const wanted = typeof path === "string" ? path.trim() : "";
  const route = toolRoutes(current).find((candidate) => candidate.path === wanted || candidate.path === "/" + wanted);
  if (!route) throw new Error("IT-Tools has no tool at " + wanted + ". Find its path with find_tools.");
  await current.push(route.path);
  await contentShown();
  return describe(route);
}

function textFields(): TextField[] {
  const area = content();
  if (!area) return [];
  return Array.from(area.querySelectorAll<TextField>("input, textarea")).filter(
    (field) => field instanceof HTMLTextAreaElement || TEXT_TYPES.has(field.getAttribute("type") ?? ""),
  );
}

function labelOf(field: TextField): string {
  const byFor = field.id ? document.querySelector(`label[for="${CSS.escape(field.id)}"]`) : null;
  const own =
    byFor ??
    field.closest(".c-input-text")?.querySelector(":scope > label") ??
    field.closest(".n-form-item")?.querySelector(".n-form-item-label");
  const text = own?.textContent?.trim() || field.getAttribute("aria-label") || field.placeholder || "";
  return text.replace(/\s+/g, " ").replace(/:$/, "");
}

function clipText(text: string): { text: string; length: number; cut?: boolean } {
  return text.length > MAX_READ ? { text: text.slice(0, MAX_READ), length: text.length, cut: true } : { text, length: text.length };
}

function readTool(): unknown {
  const current = needRouter();
  const route = current.currentRoute.value;
  const meta = record(route.meta);
  if (meta.isTool !== true) return { open: null, fields: [], page: clipText("") };
  const fields: Field[] = textFields().map((field, index) => ({
    index,
    label: labelOf(field),
    value: field.value.length > MAX_READ ? field.value.slice(0, MAX_READ) : field.value,
    readonly: field.readOnly || field.disabled,
    multiline: field instanceof HTMLTextAreaElement,
  }));
  return {
    open: { path: route.path, name: String(meta.name ?? route.path) },
    fields,
    page: clipText(content()?.innerText ?? ""),
  };
}

function setField(which: unknown, value: unknown): { ok: boolean; label: string } {
  if (typeof value !== "string") throw new Error("Give the field's new text as value.");
  const fields = textFields();
  let field: TextField | undefined;
  if (typeof which === "number") field = fields[which];
  else if (typeof which === "string") {
    const wanted = which.trim().toLowerCase();
    field = fields.find((candidate) => labelOf(candidate).toLowerCase() === wanted);
  }
  if (!field) throw new Error("The open tool has no field " + JSON.stringify(which) + ". read_tool lists its fields.");
  if (field.readOnly || field.disabled) throw new Error("The field " + JSON.stringify(labelOf(field)) + " only shows a result.");
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
  return { ok: true, label: labelOf(field) };
}

const CHANGES = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const CLIPPED = {
  type: "object",
  properties: {
    text: { type: "string" },
    length: { type: "number", description: "The whole text's length." },
    cut: { type: "boolean", description: "True when text holds only the first 20000 characters." },
  },
  required: ["text", "length"],
};

const TOOL_ITEM = {
  type: "object",
  properties: { path: { type: "string" }, name: { type: "string" }, description: { type: "string" } },
  required: ["path", "name", "description"],
};

const tools: ToolInfo[] = [
  {
    name: "find_tools",
    description:
      "Find IT-Tools' tools by words in their name, description or keywords (such as \"uuid\", \"yaml\", \"jwt\" or \"subnet\"). Leave search out to list every tool. Open one with its path in open_tool.",
    inputSchema: {
      type: "object",
      properties: { search: { type: "string", description: "Words to look for." } },
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: { tools: { type: "array", description: "At most 50 matching tools.", items: TOOL_ITEM } },
      required: ["tools"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    phrase: "Looked up tools for {search}",
  },
  {
    name: "open_tool",
    description: "Show one tool by its path from find_tools (such as \"/uuid-generator\"). Then read_tool lists its fields.",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string", description: "The tool's path, from find_tools." } },
      required: ["path"],
      additionalProperties: false,
    },
    outputSchema: { ...TOOL_ITEM, additionalProperties: false },
    annotations: CHANGES,
    phrase: "Opened {path}",
  },
  {
    name: "read_tool",
    description:
      "Read the open tool: its text fields in order, each with its index, label, value and whether it only shows a result, and the text of its page (results that are not in a field, such as tables and statistics).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    outputSchema: {
      type: "object",
      properties: {
        open: {
          type: ["object", "null"],
          description: "The open tool, or null on the home page.",
          properties: { path: { type: "string" }, name: { type: "string" } },
        },
        fields: {
          type: "array",
          items: {
            type: "object",
            properties: {
              index: { type: "number" },
              label: { type: "string" },
              value: { type: "string" },
              readonly: { type: "boolean", description: "True for a field that only shows a result." },
              multiline: { type: "boolean" },
            },
            required: ["index", "label", "value", "readonly", "multiline"],
          },
        },
        page: CLIPPED,
      },
      required: ["open", "fields", "page"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    phrase: "Read the tool",
  },
  {
    name: "set_field",
    description:
      "Replace the text in one of the open tool's fields, by its index or its exact label from read_tool. The tool updates its result on its own; read_tool again to read it.",
    inputSchema: {
      type: "object",
      properties: {
        field: { type: ["number", "string"], description: "The field's index, or its label." },
        value: { type: "string", description: "The field's whole new text." },
      },
      required: ["field", "value"],
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: { ok: { type: "boolean" }, label: { type: "string", description: "The label of the field it set." } },
      required: ["ok", "label"],
      additionalProperties: false,
    },
    annotations: CHANGES,
    phrase: "Filled in {field}",
  },
];

async function call(name: string, args: unknown): Promise<unknown> {
  const input = record(args);
  switch (name) {
    case "find_tools":
      return { tools: findTools(input.search) };
    case "open_tool":
      return openTool(input.path);
    case "read_tool":
      return readTool();
    case "set_field":
      return setField(input.field, input.value);
    default:
      throw new Error("IT-Tools has no tool called " + name + ". Its tools are find_tools, open_tool, read_tool and set_field.");
  }
}

connect({ applyTheme: false }).catch(() => {});

const context = (document as unknown as { modelContext?: ModelContext }).modelContext;
if (context && typeof context.registerTool === "function") {
  for (const tool of tools) {
    context
      .registerTool({
        name: tool.name,
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema,
        outputSchema: tool.outputSchema,
        annotations: tool.annotations,
        phrase: tool.phrase,
        execute: (input) => call(tool.name, input),
      })
      .catch(() => {});
  }
} else {
  (window as unknown as ToolsWindow).mistyIntegration = { tools, call };
}
