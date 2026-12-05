import { connect } from "@misty/sdk";
import type { PageTool } from "@misty/sdk";

interface CyberChefArg {
  name?: string;
  type?: string;
  value?: unknown;
}

interface CyberChefOperation {
  description?: string;
  args?: CyberChefArg[];
}

interface RecipeStep {
  op: string;
  args: unknown[];
  disabled?: boolean;
  breakpoint?: boolean;
}

interface CyberChefApp {
  baking?: boolean;
  operations?: Record<string, CyberChefOperation>;
  manager: {
    input: { getInput(): unknown };
    output: { outputEditorView: { state: { doc: { toString(): string } } } };
  };
  getRecipeConfig(): RecipeStep[] | null;
  setRecipeConfig(recipe: RecipeStep[]): void;
  setInput(text: string): void;
  autoBake(): void;
  bake(): void;
  loaded(...args: unknown[]): unknown;
}

type ToolInfo = Omit<PageTool, "execute">;

interface CyberChefWindow {
  app?: CyberChefApp;
  mistyIntegration?: { tools: ToolInfo[]; call: (name: string, args: unknown) => unknown };
}

interface ModelContext {
  registerTool?(tool: PageTool): Promise<void>;
}

interface Clipped {
  text: string;
  length: number;
  cut?: boolean;
}

interface FoundOperation {
  op: string;
  description: string;
  args: CyberChefArg[];
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: Error): void;
}

const MAX_READ = 20000;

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function record(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function operationsOf(app: CyberChefApp): Record<string, CyberChefOperation> {
  const all = app.operations;
  return isRecord(all) ? all : {};
}

const chef = window as unknown as CyberChefWindow;

const appReady = deferred<CyberChefApp>();
let app: CyberChefApp | null = null;

function isLoaded(): boolean {
  return !document.getElementById("loader-wrapper") || document.body.classList.contains("loaded");
}

window.addEventListener("load", () => {
  const found = chef.app;
  if (!found || typeof found.getRecipeConfig !== "function") {
    appReady.reject(new Error("CyberChef didn't start."));
    return;
  }
  if (isLoaded()) {
    appReady.resolve(found);
    return;
  }
  const original = found.loaded;
  found.loaded = function (this: unknown, ...args: unknown[]) {
    const result = original.apply(this, args);
    if (isLoaded()) {
      found.loaded = original;
      appReady.resolve(found);
    }
    return result;
  };
});

function recipeText(current: CyberChefApp): string {
  try {
    return JSON.stringify(current.getRecipeConfig() || []);
  } catch {
    return "[]";
  }
}

function inputText(current: CyberChefApp): string {
  try {
    return String(current.manager.input.getInput() || "");
  } catch {
    return "";
  }
}

function outputText(current: CyberChefApp): string {
  try {
    return current.manager.output.outputEditorView.state.doc.toString();
  } catch {
    return "";
  }
}

void appReady.promise.then((found) => {
  app = found;
});

function needApp(): CyberChefApp {
  if (!app) throw new Error("CyberChef is still starting. Try again in a moment.");
  return app;
}

function clip(text: string): Clipped {
  return text.length > MAX_READ ? { text: text.slice(0, MAX_READ), length: text.length, cut: true } : { text, length: text.length };
}

function operations(search: unknown): FoundOperation[] {
  const all = operationsOf(needApp());
  const words = typeof search === "string" ? search.toLowerCase().split(/\s+/).filter(Boolean) : [];
  return Object.keys(all)
    .filter((name) => {
      if (!words.length) return true;
      const haystack = (name + " " + String(all[name].description || "")).toLowerCase();
      return words.every((word) => haystack.indexOf(word) >= 0);
    })
    .slice(0, 50)
    .map((name) => {
      const op: CyberChefOperation = isRecord(all[name]) ? all[name] : {};
      const text = new DOMParser().parseFromString(String(op.description || ""), "text/html");
      return {
        op: name,
        description: (text.body ? (text.body.textContent ?? "") : "").slice(0, 300),
        args: (Array.isArray(op.args) ? op.args : []).map((arg) => ({ name: arg.name, type: arg.type, value: arg.value })),
      };
    });
}

const CHANGES = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const tools: ToolInfo[] = [
  {
    name: "read_kitchen",
    description:
      "Read CyberChef's kitchen: the recipe (its operations in order, each with its args), the input and the output, and whether it is baking now.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    outputSchema: {
      type: "object",
      properties: {
        baking: { type: "boolean" },
        recipe: {
          type: "array",
          items: {
            type: "object",
            properties: { op: { type: "string" }, args: { type: "array" }, disabled: { type: "boolean" }, breakpoint: { type: "boolean" } },
          },
        },
        input: {
          type: "object",
          properties: {
            text: { type: "string" },
            length: { type: "number", description: "The whole text's length." },
            cut: { type: "boolean", description: "True when text holds only the first 20000 characters." },
          },
          required: ["text", "length"],
        },
        output: {
          type: "object",
          properties: {
            text: { type: "string" },
            length: { type: "number", description: "The whole text's length." },
            cut: { type: "boolean", description: "True when text holds only the first 20000 characters." },
          },
          required: ["text", "length"],
        },
      },
      required: ["baking", "recipe", "input", "output"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    phrase: "Read the kitchen",
  },
  {
    name: "find_operations",
    description:
      "Find CyberChef operations by words in their name or description (such as \"base64\", \"xor\" or \"gunzip\"), with the args each takes and their defaults. Use the op names and args in set_recipe.",
    inputSchema: {
      type: "object",
      properties: { search: { type: "string", description: "Words to look for." } },
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: {
        operations: {
          type: "array",
          description: "At most 50 matching operations.",
          items: {
            type: "object",
            properties: {
              op: { type: "string" },
              description: { type: "string" },
              args: {
                type: "array",
                items: { type: "object", properties: { name: { type: "string" }, type: { type: "string" }, value: {} } },
              },
            },
            required: ["op", "description", "args"],
          },
        },
      },
      required: ["operations"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    phrase: "Looked up operations for {search}",
  },
  {
    name: "set_recipe",
    description:
      "Replace the recipe with these operations, in order: each is {\"op\": name, \"args\": [values in the order find_operations lists them]}. It bakes when auto bake is on; call bake otherwise, then read_kitchen for the output.",
    inputSchema: {
      type: "object",
      properties: {
        recipe: {
          type: "array",
          description: "The operations, in the order they run.",
          items: {
            type: "object",
            properties: {
              op: { type: "string", description: "The operation's name, from find_operations." },
              args: { type: "array", description: "Its args, in the order find_operations lists them; its defaults when left out." },
              disabled: { type: "boolean", description: "Keep it in the recipe but skip it." },
              breakpoint: { type: "boolean", description: "Stop baking before it." },
            },
            required: ["op"],
          },
        },
      },
      required: ["recipe"],
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: { ok: { type: "boolean", description: "True once the recipe is set." } },
      required: ["ok"],
      additionalProperties: false,
    },
    annotations: CHANGES,
    phrase: "Set the recipe",
  },
  {
    name: "set_input",
    description: "Replace the input with this text. It bakes when auto bake is on.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string", description: "The whole input." } },
      required: ["text"],
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: { ok: { type: "boolean", description: "True once the input is set." } },
      required: ["ok"],
      additionalProperties: false,
    },
    annotations: CHANGES,
    phrase: "Set the input",
  },
  {
    name: "bake",
    description: "Run the recipe on the input now. The output shows in read_kitchen once it has baked.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    outputSchema: {
      type: "object",
      properties: { ok: { type: "boolean", description: "True once baking has started." } },
      required: ["ok"],
      additionalProperties: false,
    },
    annotations: CHANGES,
    phrase: "Baked the recipe",
  },
];

function recipeOf(steps: unknown[], known: Record<string, CyberChefOperation>): RecipeStep[] {
  return steps.map((step) => {
    const op = record(step);
    if (typeof op.op !== "string" || !known[op.op])
      throw new Error("CyberChef has no operation called " + op.op + ". Look it up with find_operations.");
    const listed = known[op.op].args;
    const defaults = (Array.isArray(listed) ? listed : []).map((arg): unknown => {
      const value: unknown = arg.value;
      return Array.isArray(value) ? (value as unknown[])[0] : value;
    });
    const out: RecipeStep = { op: op.op, args: Array.isArray(op.args) ? (op.args as unknown[]) : defaults };
    if (op.disabled) out.disabled = true;
    if (op.breakpoint) out.breakpoint = true;
    return out;
  });
}

function call(name: string, args: unknown): unknown {
  const input = record(args);
  const current = needApp();
  switch (name) {
    case "read_kitchen":
      return {
        baking: !!current.baking,
        recipe: JSON.parse(recipeText(current)) as unknown,
        input: clip(inputText(current)),
        output: clip(outputText(current)),
      };
    case "find_operations":
      return { operations: operations(input.search) };
    case "set_recipe": {
      if (!Array.isArray(input.recipe))
        throw new Error(
          "Give the recipe as a list of operations, each {\"op\": name, \"args\": [...]}, with names from find_operations.",
        );
      current.setRecipeConfig(recipeOf(input.recipe as unknown[], operationsOf(current)));
      current.autoBake();
      return { ok: true };
    }
    case "set_input":
      if (typeof input.text !== "string") throw new Error("Give the input as text, in text.");
      current.setInput(input.text);
      current.autoBake();
      return { ok: true };
    case "bake":
      current.bake();
      return { ok: true };
    default:
      throw new Error(
        "CyberChef has no tool called " + name + ". Its tools are read_kitchen, find_operations, set_recipe, set_input and bake.",
      );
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
  chef.mistyIntegration = { tools, call };
}
