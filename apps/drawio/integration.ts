import { agentOfCall, connect, joinAsAgent, openDocument } from "@misty/sdk";
import type {
  AgentInRoom,
  AvatarTone,
  FileRoom,
  Identity,
  JsonSchema,
  Misty,
  OpenedDocument,
  PageTool,
  Peer,
  SaveOptions,
  Theme,
  Undone,
  Verb,
} from "@misty/sdk";
import { CANVAS_SPECS, peersOf, provideCanvas } from "@misty/sdk/canvas";
import type {
  CanvasAddInput,
  CanvasChangeInput,
  CanvasIdsInput,
  CanvasObject,
  CanvasPage,
  CanvasRead,
  CanvasReadInput,
  CanvasTools,
} from "@misty/sdk/canvas";

type YDoc = FileRoom["doc"];
type YMap = ReturnType<YDoc["getMap"]>;
type Fields = Record<string, unknown>;
type ViewState = Record<string, unknown>;

interface Point {
  x: number;
  y: number;
}

interface Geometry {
  x: number;
  y: number;
  width: number;
  height: number;
  clone(): Geometry;
}

interface DrawioCell {
  id: string | null;
  value: unknown;
  style: string | null;
  parent: DrawioCell | null;
  source: DrawioCell | null;
  target: DrawioCell | null;
  children: DrawioCell[] | null;
  mistySource?: unknown;
  mistyTarget?: unknown;
  getChildCount(): number;
  getChildAt(index: number): DrawioCell;
  getIndex(child: DrawioCell): number;
  insert(child: DrawioCell): DrawioCell;
  setTerminal(terminal: DrawioCell | null | undefined, isSource: boolean): unknown;
}

interface GraphChange {
  cell?: unknown;
}

interface ChildChange {
  child: DrawioCell | null;
}

interface UndoableEdit {
  changes?: (GraphChange | null)[] | null;
}

interface ModelEvent {
  getProperty(name: "edit"): UndoableEdit | null | undefined;
}

type ModelListener = (sender: unknown, event: ModelEvent) => void;

interface GraphModel {
  getRoot(): DrawioCell;
  getCell(id: unknown): DrawioCell | null | undefined;
  getParent(cell: DrawioCell): DrawioCell | null;
  isEdge(cell: DrawioCell): boolean;
  isVertex(cell: DrawioCell): boolean;
  getChildCount(cell: DrawioCell): number;
  getGeometry(cell: DrawioCell): Geometry | null;
  beginUpdate(): void;
  endUpdate(): void;
  setStyle(cell: DrawioCell, style: string): void;
  setValue(cell: DrawioCell, value: unknown): void;
  setGeometry(cell: DrawioCell, geometry: Geometry): void;
  setTerminal(cell: DrawioCell, terminal: DrawioCell | null | undefined, isSource: boolean): void;
  add(parent: DrawioCell, child: DrawioCell): void;
  addListener(name: string, listener: ModelListener): void;
}

interface GraphView {
  translate: Point;
  scale: number;
  getState(cell: DrawioCell): object | null;
  addListener(name: string, listener: () => void): void;
}

interface GraphMouseEvent {
  getX(): number;
  getY(): number;
}

interface GraphMouseListener {
  mouseDown(sender: unknown, mouse: GraphMouseEvent): void;
  mouseMove(sender: unknown, mouse: GraphMouseEvent): void;
  mouseUp(sender: unknown, mouse: GraphMouseEvent): void;
}

interface Graph {
  model: GraphModel;
  container: HTMLElement;
  view: GraphView;
  getViewState(): ViewState | null;
  createViewState(node: Element): ViewState;
  saveViewState(state: ViewState, node: Element): void;
  getSelectionCells(): DrawioCell[];
  getSelectionModel(): { addListener(name: string, listener: () => void): void };
  addMouseListener(listener: GraphMouseListener): void;
  convertValueToString(cell: DrawioCell): string | null;
  isHtmlLabel(cell: DrawioCell): boolean;
  getFreeInsertPoint?: () => Point | null;
  setSelectionCells(cells: DrawioCell[]): void;
  scrollCellToVisible(cell: DrawioCell): void;
  getBoundingBoxFromGeometry(cells: DrawioCell[], includeEdges: boolean): Point | null;
  importCells(cells: DrawioCell[], dx: number, dy: number, target: DrawioCell): DrawioCell[];
  getDefaultParent(): DrawioCell;
  insertVertex(
    parent: DrawioCell,
    id: string | null,
    value: unknown,
    x: number,
    y: number,
    width: number,
    height: number,
    style: string,
  ): DrawioCell;
  insertEdge(
    parent: DrawioCell,
    id: string | null,
    value: unknown,
    source: DrawioCell,
    target: DrawioCell,
    style: string,
  ): DrawioCell;
  setCellStyles(key: string, value: string | null, cells: DrawioCell[]): void;
  setAttributeForCell(cell: DrawioCell, name: string, value: unknown): void;
  removeCells(cells: DrawioCell[], includeEdges: boolean): DrawioCell[] | null;
}

interface UndoManager {
  history: unknown[];
  indexOfNextAdd: number;
  fireEvent(event: object): void;
}

interface Editor {
  graph: Graph;
  undoManager: UndoManager;
  setModified(modified: boolean): void;
  extractGraphModel(node: Element, allowSvg: boolean): Element | null;
  addListener(name: string, listener: () => void): void;
}

interface Page {
  root: DrawioCell | null;
  viewState: ViewState | null;
  getId(): string;
  getName(): string;
}

interface DrawioFile {
  patch?: (patches: Fields[], resolver: null, undoable: boolean, immediate: boolean, ignoreShared: boolean) => void;
}

interface EditorUi {
  embedMessageSource: unknown;
  onBeforeUnload: () => string | null;
  editor: Editor;
  currentPage: Page;
  pages: Page[] | null;
  viewStateProperties?: Record<string, unknown>;
  diagramContainer?: HTMLElement;
  getJsonForCell(cell: DrawioCell): Fields;
  getCellForJson(json: Fields): DrawioCell;
  updatePageRoot(page: Page): void;
  getViewStateProperty(state: ViewState, key: string): unknown;
  getCurrentFile(): DrawioFile | null;
  getFileData(forceXml?: boolean, forceSvg?: boolean): string;
  handleError(error: { message: string }): void;
  selectPage(page: Page): void;
  stringToCells(xml: string): DrawioCell[];
  loadMermaid(onLoad: () => void, onError: (error: unknown) => void): void;
  parseMermaidDiagram(
    text: string,
    config: null,
    onSuccess: (xml: string) => void,
    onError: (error: unknown) => void,
    title: null,
    version: unknown,
  ): void;
  setDarkMode?: (dark: boolean) => void;
}

interface EditorUiClass {
  DIFF_INSERT: string;
  DIFF_REMOVE: string;
  DIFF_UPDATE: string;
  isMermaidSupported(): boolean;
  getInsertMermaidVersion?: () => unknown;
  getInsertMermaidConfig(): unknown;
}

interface DrawioAppClass {
  new (...args: never[]): unknown;
  initPluginCallback?: () => void;
  embedModePluginsCount: number;
}

interface CellHighlight {
  opacity: number;
  highlight(state: object): void;
  destroy(): void;
}

interface Codec {
  encode(model: GraphModel): Element;
}

interface MxUtils {
  createXmlDocument(): XMLDocument;
  getXml(node: Node): string;
  parseXml(xml: string): Document;
  getOffset(container: HTMLElement): Point;
  htmlEntities(text: string, newline: boolean): string;
  isNode(value: unknown): boolean;
}

declare global {
  interface Window {
    App?: DrawioAppClass;
    Draw: { loadPlugin(plugin: (ui: EditorUi) => void): void };
    checkAllLoaded?: (this: unknown, ...args: unknown[]) => unknown;
    mxScriptsLoaded?: boolean;
    mxWinLoaded?: boolean;
    DRAWIO_SERVER_URL?: string;
    EditorUi: EditorUiClass;
    SelectPage?: new (...args: never[]) => object;
    mxCurrentRootChange?: new (...args: never[]) => object;
    mxChildChange: new (...args: never[]) => ChildChange;
    mxRootChange: new (...args: never[]) => object;
    mxCell: new () => DrawioCell;
    mxGraphModel: new (root?: DrawioCell | null) => GraphModel;
    mxCodec: new (document?: XMLDocument) => Codec;
    mxCellHighlight: new (graph: Graph, color: string, strokeWidth: number, dashed: boolean) => CellHighlight;
    mxEventObject: new (name: string) => object;
    mxEvent: { CHANGE: string; SCALE: string; TRANSLATE: string; SCALE_AND_TRANSLATE: string; CLEAR: string };
    mxUtils: MxUtils;
    mxMermaidToDrawio?: {
      wrapGroup?: (xml: string, text: string, config: unknown, options: { version: unknown } | null) => string;
    };
  }
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

type DrawioMessage = Record<string, unknown>;

interface Part {
  page: string;
  id: string;
}

interface PageUpdate {
  name?: string;
  view?: Record<string, string>;
  previous?: string;
  cells?: Fields;
}

interface OtherView {
  name: string;
  color: string;
  cursor: HTMLDivElement;
  highlights: CellHighlight[];
}

type CellKind = "layer" | "edge" | "group" | "vertex" | "cell";

interface DrawioObject extends CanvasObject {
  type: CellKind;
  style?: string;
  page: string;
}

interface DrawioReadInput extends CanvasReadInput {
  xml?: boolean;
}

interface DrawioRead extends CanvasRead {
  objects: DrawioObject[];
  file: string | null;
  pages: CanvasPage[];
  page: string;
  xml?: string;
}

interface DrawioAddInput extends CanvasAddInput {
  xml?: string;
  x?: number;
  y?: number;
  page?: string;
}

interface DrawioAdded {
  ids: string[];
  given?: Record<string, string>;
}

interface DrawioChangeInput extends CanvasChangeInput {
  page?: string;
}

interface DrawioChanged {
  changed: string[];
  missing?: string[];
}

interface DrawioRemoveInput extends CanvasIdsInput {
  include_edges?: boolean;
  page?: string;
}

interface DrawioRemoved {
  removed: string[];
  missing?: string[];
}

interface MermaidInput {
  mermaid: string;
  x?: number;
  y?: number;
  page?: string;
}

interface ExportInput {
  format?: string;
  name?: string;
  page?: string;
}

interface Exported {
  bytes: Uint8Array;
  mime: string;
  extension: string;
}

type ExportResult = { name: string; content: string } | { file: { id: string; name: string } };

const OPTIONS: Record<string, string> = {
  embed: "1",
  proto: "json",
  stealth: "1",
  pwa: "0",
  plugins: "0",
  noSaveBtn: "1",
  noExitBtn: "1",
  saveAndExit: "0",
  libraries: "1",
};
const CELLS = "drawio:cells";
const PAGES = "drawio:pages";
const ORDER = "misty:order";
const VIEW = "view:";
const SEP = "\u001f";
const LOCAL = { drawio: true };
const MAX_SELECTION = 100;
const POINTER_EVERY_MS = 80;
const REPLY_WITHIN_MS = 60000;
const TONES: Record<AvatarTone, string> = {
  red: "#eab7ab",
  orange: "#f0c38e",
  yellow: "#f0d58c",
  green: "#c5cf8e",
  blue: "#a0c4d4",
  purple: "#d3b3c9",
  gray: "#d5c9b8",
};
const INK = "#3c3836";
const REMOVED: Fields = { style: null, source: "", target: "", vertex: 0, edge: 0, connectable: 1, visible: 1, collapsed: 0 };
const VERTEX_STYLE = "rounded=1;whiteSpace=wrap;html=1;";
const EDGE_STYLE = "edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;";

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  promise.catch(() => {});
  return { promise, resolve, reject };
}

function object(value: unknown): Fields {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Fields) : {};
}

function same(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object") return false;
  return JSON.stringify(left) === JSON.stringify(right);
}

function setOptions(): void {
  try {
    const params = new URLSearchParams(window.location.search);
    let changed = params.has("dev");
    params.delete("dev");
    Object.keys(OPTIONS).forEach((key) => {
      if (params.get(key) !== OPTIONS[key]) {
        params.set(key, OPTIONS[key]);
        changed = true;
      }
    });
    if (changed) {
      history.replaceState(history.state, "", window.location.pathname + "?" + params.toString() + window.location.hash);
    }
  } catch {
    return;
  }
  try {
    window.DRAWIO_SERVER_URL = new URL("./", window.location.href).href;
  } catch {
    return;
  }
}

setOptions();

const editor = deferred<EditorUi>();
const drawioReady = deferred<void>();
let hooked = false;

const port = {
  postMessage(data: unknown): void {
    Promise.resolve().then(() => {
      fromDrawio(data);
    });
  },
};

function adopt(ui: EditorUi): void {
  ui.embedMessageSource = port;
  ui.onBeforeUnload = () => null;
  editor.resolve(ui);
}

function hook(): void {
  if (hooked || typeof window.App !== "function" || typeof window.App.initPluginCallback !== "function") return;
  hooked = true;
  window.App.initPluginCallback();
  window.App.embedModePluginsCount++;
  window.Draw.loadPlugin(adopt);
}

document.addEventListener("DOMContentLoaded", () => {
  const original = window.checkAllLoaded;
  if (typeof original !== "function") return;
  window.checkAllLoaded = function (this: unknown, ...args: unknown[]) {
    if (window.mxScriptsLoaded && window.mxWinLoaded) hook();
    return original.apply(this, args);
  };
});
window.addEventListener("load", hook);

let nextRequest = 1;
const replies = new Map<number, Deferred<DrawioMessage>>();
const loads: Deferred<DrawioMessage>[] = [];

function toDrawio(message: DrawioMessage): void {
  const event = new MessageEvent("message", { data: JSON.stringify(message) });
  Object.defineProperty(event, "source", { value: port });
  window.dispatchEvent(event);
}

function within<T>(parts: Deferred<T>, what: string): Promise<T> {
  const timer = setTimeout(() => {
    parts.reject(new Error("draw.io didn't finish " + what + "."));
  }, REPLY_WITHIN_MS);
  return parts.promise.then(
    (value) => {
      clearTimeout(timer);
      return value;
    },
    (error: unknown) => {
      clearTimeout(timer);
      throw error;
    },
  );
}

function ask(action: string, fields: DrawioMessage): Promise<DrawioMessage> {
  const id = nextRequest++;
  const parts = deferred<DrawioMessage>();
  replies.set(id, parts);
  const message = Object.assign({}, fields, { action, mistyRequest: id });
  Promise.resolve().then(() => {
    toDrawio(message);
  });
  return within(parts, action === "export" ? "the export" : action).finally(() => {
    replies.delete(id);
  });
}

function loadDrawio(xml: string): Promise<DrawioMessage> {
  const parts = deferred<DrawioMessage>();
  loads.push(parts);
  Promise.resolve().then(() => {
    toDrawio({ action: "load", xml: xml || "", autosave: 0, noExitBtn: 1, saveAndExit: 0 });
  });
  return within(parts, "opening the diagram");
}

function fromDrawio(data: unknown): void {
  let parsed: unknown;
  try {
    parsed = typeof data === "string" ? JSON.parse(data) : data;
  } catch {
    return;
  }
  if (!parsed || typeof parsed !== "object") return;
  const message = parsed as DrawioMessage;
  if (message.event === "init") {
    drawioReady.resolve();
    return;
  }
  if (message.event === "load") {
    const waiting = loads.shift();
    if (!waiting) return;
    if (message.error) waiting.reject(new Error(String(message.error)));
    else waiting.resolve(message);
    return;
  }
  const request = object(message.message).mistyRequest;
  const reply = typeof request === "number" ? replies.get(request) : null;
  if (!reply) return;
  if (message.error) reply.reject(new Error(String(message.error)));
  else reply.resolve(message);
}

let ui: EditorUi | null = null;
let misty: Misty | null = null;
let room: FileRoom | null = null;
let doc!: YDoc;
let cells!: YMap;
let pages!: YMap;
let MapType!: new () => YMap;
let shown = false;
let bound = false;
let applying: Set<DrawioCell> | null = null;
let flushing = false;
let flushQueued = false;
let pagesRemote = false;
const dirty = new Map<string, Set<string>>();
const pageCells = new Map<string, Set<string>>();
const parentOf = new Map<string, string>();
const kids = new Map<string, Set<string>>();
let onLocalChange: (() => void) | null = null;
const shownParts = deferred<void>();
let fileName = "";
let fileFolder: string | undefined;

function keyOf(pageId: string, cellId: string | null): string {
  return pageId + SEP + cellId;
}

function split(key: string): Part | null {
  const at = typeof key === "string" ? key.indexOf(SEP) : -1;
  return at < 0 ? null : { page: key.slice(0, at), id: key.slice(at + 1) };
}

function isMap(value: unknown): value is YMap {
  if (value == null) return false;
  const candidate = value as { get?: unknown; set?: unknown };
  return typeof candidate.get === "function" && typeof candidate.set === "function";
}

function reindex(key: string): void {
  const part = split(key);
  if (!part) return;
  const old = parentOf.get(key);
  if (old !== undefined) {
    const before = kids.get(keyOf(part.page, old));
    if (before) {
      before.delete(part.id);
      if (!before.size) kids.delete(keyOf(part.page, old));
    }
    parentOf.delete(key);
  }
  const entry = cells.get(key);
  let inPage = pageCells.get(part.page);
  if (!isMap(entry)) {
    if (inPage) {
      inPage.delete(part.id);
      if (!inPage.size) pageCells.delete(part.page);
    }
    return;
  }
  if (!inPage) pageCells.set(part.page, (inPage = new Set<string>()));
  inPage.add(part.id);
  const found = entry.get("parent");
  const parent = typeof found === "string" ? found : "";
  parentOf.set(key, parent);
  let siblings = kids.get(keyOf(part.page, parent));
  if (!siblings) kids.set(keyOf(part.page, parent), (siblings = new Set<string>()));
  siblings.add(part.id);
}

function orderIn(pageId: string, id: string): number {
  const entry = cells.get(keyOf(pageId, id));
  const order = isMap(entry) ? entry.get(ORDER) : null;
  return typeof order === "number" && isFinite(order) ? order : 0;
}

function roomChildren(pageId: string, parentId: string | null): string[] {
  const set = kids.get(keyOf(pageId, parentId));
  if (!set) return [];
  return Array.from(set).sort(
    (left, right) => orderIn(pageId, left) - orderIn(pageId, right) || (left < right ? -1 : left > right ? 1 : 0),
  );
}

function roomPageIds(): string[] {
  const ids: string[] = [];
  pages.forEach((entry, id) => {
    if (isMap(entry)) ids.push(id);
  });
  const orderOf = (id: string): number => {
    const order = (pages.get(id) as YMap).get("order");
    return typeof order === "number" && isFinite(order) ? order : 0;
  };
  return ids.sort((left, right) => orderOf(left) - orderOf(right) || (left < right ? -1 : left > right ? 1 : 0));
}

function fieldsOf(entry: YMap): Fields {
  const fields: Fields = entry.toJSON();
  delete fields[ORDER];
  return fields;
}

function cellJson(cell: DrawioCell): Fields {
  const json = ui!.getJsonForCell(cell);
  delete json.id;
  delete json.previous;
  Object.keys(json).forEach((key) => {
    if (json[key] === undefined || typeof json[key] === "function") delete json[key];
  });
  return json;
}

function walk(cell: DrawioCell, visit: (cell: DrawioCell) => void): void {
  visit(cell);
  const count = cell.getChildCount();
  for (let index = 0; index < count; index++) walk(cell.getChildAt(index), visit);
}

function currentPage(): Page {
  return ui!.currentPage;
}

function pageIdOf(page: Page | null): string {
  return page ? page.getId() : "page";
}

function rootOf(page: Page | null): DrawioCell | null {
  const editorUi = ui!;
  if (!page || page === editorUi.currentPage) return editorUi.editor.graph.model.getRoot();
  if (page.root == null) editorUi.updatePageRoot(page);
  return page.root;
}

function viewOf(page: Page | null): Record<string, string> {
  const editorUi = ui!;
  let state = !page || page === editorUi.currentPage ? editorUi.editor.graph.getViewState() : page.viewState;
  if (state == null && page) {
    editorUi.updatePageRoot(page);
    state = page.viewState;
  }
  const result: Record<string, string> = {};
  if (state == null) return result;
  const viewState = state;
  Object.keys(editorUi.viewStateProperties || {}).forEach((key) => {
    const json: string | undefined = JSON.stringify(editorUi.getViewStateProperty(viewState, key));
    if (json !== undefined) result[key] = json;
  });
  return result;
}

function writeFields(key: string, json: Fields): YMap {
  let entry = cells.get(key);
  if (!isMap(entry)) {
    entry = new MapType();
    cells.set(key, entry);
  }
  const target = entry;
  Object.keys(json).forEach((name) => {
    if (!same(target.get(name), json[name])) target.set(name, json[name]);
  });
  Array.from(target.keys()).forEach((name) => {
    if (name !== ORDER && !(name in json)) target.delete(name);
  });
  return target;
}

function spread(low: number | null, high: number | null, step: number, count: number): number {
  if (low === null) return high === null ? step + 1 : high - (count - step);
  if (high === null) return low + step + 1;
  return low + ((high - low) * (step + 1)) / (count + 1);
}

function placeChildren(pageId: string, children: DrawioCell[], changed: Set<DrawioCell> | null): void {
  const entries = children.map((child) => (child.id == null ? null : cells.get(keyOf(pageId, child.id))));
  const orders = entries.map((entry): number | null => {
    const order = isMap(entry) ? entry.get(ORDER) : null;
    return typeof order === "number" && isFinite(order) ? order : null;
  });
  const moving = (index: number): boolean => !changed || changed.has(children[index]);
  const nextSteady = (index: number): number => {
    for (let next = index + 1; next < children.length; next++) {
      const steady = orders[next];
      if (!moving(next) && steady !== null) return steady;
    }
    return Infinity;
  };
  const anchored: boolean[] = [];
  let last = -Infinity;
  for (let index = 0; index < children.length; index++) {
    const order = orders[index];
    const fits =
      isMap(entries[index]) && order !== null && order > last && (!moving(index) || order < nextSteady(index));
    anchored[index] = fits;
    if (fits && order !== null) last = order;
  }
  let placed: (number | null)[] = orders.slice();
  let crowded = false;
  let at = 0;
  while (at < children.length) {
    if (anchored[at]) {
      at++;
      continue;
    }
    const start = at;
    while (at < children.length && !anchored[at]) at++;
    const low = start > 0 ? placed[start - 1] : null;
    const high = at < children.length ? placed[at] : null;
    const count = at - start;
    for (let step = 0; step < count; step++) {
      const value = spread(low, high, step, count);
      const floor = step > 0 ? placed[start + step - 1] : low;
      if (!(floor === null || value > floor) || !(high === null || value < high) || !isFinite(value)) crowded = true;
      placed[start + step] = value;
    }
  }
  if (crowded) placed = children.map((_, index) => index + 1);
  const final = placed;
  entries.forEach((entry, index) => {
    if (isMap(entry) && entry.get(ORDER) !== final[index]) entry.set(ORDER, final[index]);
  });
}

function syncPageMeta(page: Page | null): void {
  const id = pageIdOf(page);
  let entry = pages.get(id);
  if (!isMap(entry)) {
    entry = new MapType();
    pages.set(id, entry);
  }
  const target = entry;
  const name = page ? page.getName() : null;
  if (typeof name === "string" && target.get("name") !== name) target.set("name", name);
  const view = viewOf(page);
  Object.keys(view).forEach((key) => {
    if (target.get(VIEW + key) !== view[key]) target.set(VIEW + key, view[key]);
  });
}

function syncPageCells(page: Page | null): void {
  const pageId = pageIdOf(page);
  const root = rootOf(page);
  if (!root) return;
  const present = new Set<string>();
  walk(root, (cell) => {
    if (cell.id == null) return;
    present.add(String(cell.id));
    writeFields(keyOf(pageId, cell.id), cellJson(cell));
    if (cell.getChildCount() > 0) placeChildren(pageId, cell.children!, null);
  });
  const known = pageCells.get(pageId);
  if (known) {
    Array.from(known).forEach((id) => {
      if (!present.has(id)) cells.delete(keyOf(pageId, id));
    });
  }
}

function syncPageOrder(list: Page[]): void {
  const room = roomPageIds();
  const ids = list.map(pageIdOf);
  if (ids.length === room.length && ids.every((id, index) => id === room[index])) return;
  ids.forEach((id, index) => {
    const entry = pages.get(id);
    if (isMap(entry) && entry.get("order") !== index + 1) entry.set("order", index + 1);
  });
}

function syncAll(): void {
  const editorUi = ui!;
  const list = editorUi.pages && editorUi.pages.length ? editorUi.pages : [editorUi.currentPage];
  const ids = new Set<string>();
  list.forEach((page) => {
    ids.add(pageIdOf(page));
    syncPageMeta(page);
    syncPageCells(page);
  });
  Array.from(pages.keys()).forEach((id) => {
    if (ids.has(id)) return;
    pages.delete(id);
    const known = pageCells.get(id);
    if (known) Array.from(known).forEach((cellId) => { cells.delete(keyOf(id, cellId)); });
  });
  syncPageOrder(list);
}

function syncCell(pageId: string, cell: DrawioCell, parents: Set<DrawioCell> | null): void {
  if (cell.id == null) return;
  const model = ui!.editor.graph.model;
  const key = keyOf(pageId, cell.id);
  const found = model.getCell(cell.id);
  if (found !== cell) {
    if (found == null && cells.has(key)) cells.delete(key);
    return;
  }
  writeFields(key, cellJson(cell));
  if (parents && cell.parent) parents.add(cell.parent);
}

function mark(set: Set<DrawioCell>, cell: DrawioCell | null | undefined, deep: boolean): void {
  if (!cell) return;
  set.add(cell);
  if (!deep) return;
  const count = cell.getChildCount();
  for (let index = 0; index < count; index++) mark(set, cell.getChildAt(index), true);
}

function onModelChange(sender: unknown, event: ModelEvent): void {
  const edit = event.getProperty("edit");
  const changes: (GraphChange | null)[] = edit && edit.changes ? edit.changes : [];
  const marked = new Set<DrawioCell>();
  let whole = false;
  let pagesChanged = false;
  changes.forEach((change) => {
    if (typeof window.SelectPage === "function" && change instanceof window.SelectPage) return;
    if (typeof window.mxCurrentRootChange === "function" && change instanceof window.mxCurrentRootChange) return;
    if (change instanceof window.mxChildChange) mark(marked, change.child, true);
    else if (change instanceof window.mxRootChange) whole = true;
    else if (change && change.cell instanceof window.mxCell) mark(marked, change.cell, false);
    else if (change) pagesChanged = true;
  });
  const collecting = applying;
  if (collecting) {
    marked.forEach((cell) => { collecting.add(cell); });
    return;
  }
  if (!marked.size && !whole && !pagesChanged) return;
  if (onLocalChange) onLocalChange();
  if (!bound) return;
  const editorUi = ui!;
  doc.transact(() => {
    if (pagesChanged) {
      syncAll();
      return;
    }
    const page = currentPage();
    if (whole) {
      syncPageMeta(page);
      syncPageCells(page);
      return;
    }
    const pageId = pageIdOf(page);
    const parents = new Set<DrawioCell>();
    marked.forEach((cell) => { syncCell(pageId, cell, parents); });
    parents.forEach((parent) => {
      if (editorUi.editor.graph.model.getCell(parent.id) === parent) placeChildren(pageId, parent.children || [], marked);
    });
  }, LOCAL);
  editorUi.editor.setModified(false);
}

function touched(key: string, remote: boolean): void {
  reindex(key);
  if (!remote) return;
  const part = split(key);
  if (!part) return;
  let set = dirty.get(part.page);
  if (!set) dirty.set(part.page, (set = new Set<string>()));
  set.add(part.id);
}

function queueFlush(): void {
  if (flushQueued) return;
  flushQueued = true;
  Promise.resolve().then(() => {
    flushQueued = false;
    flushRemote();
  });
}

function watchRoom(): void {
  doc = room!.doc;
  cells = doc.getMap(CELLS);
  pages = doc.getMap(PAGES);
  MapType = cells.constructor as new () => YMap;
  cells.forEach((entry, key) => { reindex(key); });
  cells.observeDeep((events, transaction) => {
    const remote = transaction.origin !== LOCAL;
    events.forEach((event) => {
      if (event.target === cells) {
        (event as typeof event & { keysChanged: Set<string> }).keysChanged.forEach((key) => { touched(key, remote); });
      } else if (event.path.length) {
        const first = event.path[0];
        if (typeof first === "string") touched(first, remote);
      }
    });
    if (remote) queueFlush();
  });
  pages.observeDeep((events, transaction) => {
    if (transaction.origin === LOCAL) return;
    pagesRemote = true;
    queueFlush();
  });
}

function buildRoot(pageId: string, xmlDoc: XMLDocument): Element {
  const editorUi = ui!;
  const made = new Map<unknown, DrawioCell>();
  const parents = new Map<unknown, string>();
  const ids = pageCells.get(pageId) ? Array.from(pageCells.get(pageId)!) : [];
  ids.forEach((id) => {
    const entry = cells.get(keyOf(pageId, id));
    if (!isMap(entry)) return;
    const json = fieldsOf(entry);
    json.id = id;
    const cell = editorUi.getCellForJson(json);
    made.set(id, cell);
    parents.set(id, typeof json.parent === "string" ? json.parent : "");
    cell.mistySource = json.source;
    cell.mistyTarget = json.target;
  });
  const roots: DrawioCell[] = [];
  made.forEach((cell, id) => {
    const parentId = parents.get(id);
    if (!parentId) roots.push(cell);
  });
  let root = made.get("0") && !parents.get("0") ? made.get("0") : roots[0];
  if (!root) {
    root = new window.mxCell();
    root.id = "0";
    const layer = new window.mxCell();
    layer.id = "1";
    root.insert(layer);
  }
  const top = root;
  const placed = new Set([String(top.id)]);
  const attach = (parentId: string | null): void => {
    const parent = made.get(parentId) || (parentId === top.id ? top : null);
    if (!parent) return;
    roomChildren(pageId, parentId).forEach((id) => {
      const child = made.get(id);
      if (!child || placed.has(id)) return;
      placed.add(id);
      parent.insert(child);
      attach(id);
    });
  };
  attach(top.id);
  made.forEach((cell) => {
    if (cell.mistySource && made.get(cell.mistySource)) cell.setTerminal(made.get(cell.mistySource), true);
    if (cell.mistyTarget && made.get(cell.mistyTarget)) cell.setTerminal(made.get(cell.mistyTarget), false);
    delete cell.mistySource;
    delete cell.mistyTarget;
  });
  const model = new window.mxGraphModel(top);
  return new window.mxCodec(xmlDoc).encode(model);
}

function pageNode(pageId: string, xmlDoc: XMLDocument): Element {
  const entry = pages.get(pageId);
  const diagram = xmlDoc.createElement("diagram");
  diagram.setAttribute("id", pageId);
  const name = isMap(entry) ? entry.get("name") : null;
  if (typeof name === "string") diagram.setAttribute("name", name);
  const node = buildRoot(pageId, xmlDoc);
  const graph = ui!.editor.graph;
  const state = graph.createViewState(xmlDoc.createElement("mxGraphModel"));
  if (isMap(entry)) {
    entry.forEach((value, key) => {
      if (typeof value !== "string" || key.indexOf(VIEW) !== 0) return;
      try {
        state[key.slice(VIEW.length)] = JSON.parse(value);
      } catch {
        return;
      }
    });
  }
  graph.saveViewState(state, node);
  diagram.appendChild(node);
  return diagram;
}

function roomXml(): string {
  const ids = roomPageIds();
  if (!ids.length) return "";
  const xmlDoc = window.mxUtils.createXmlDocument();
  const file = xmlDoc.createElement("mxfile");
  xmlDoc.appendChild(file);
  ids.forEach((id) => { file.appendChild(pageNode(id, xmlDoc)); });
  return window.mxUtils.getXml(file);
}

function finder(page: Page): (id: string) => DrawioCell | null | undefined {
  if (page === ui!.currentPage) {
    const model = ui!.editor.graph.model;
    return (id) => model.getCell(id);
  }
  const lookup = new Map<string, DrawioCell>();
  const root = rootOf(page);
  if (root) walk(root, (cell) => { if (cell.id != null) lookup.set(String(cell.id), cell); });
  return (id) => lookup.get(id);
}

function prevSiblingId(cell: DrawioCell): string {
  const parent = cell.parent;
  if (!parent) return "";
  const index = parent.getIndex(cell);
  return index > 0 ? String(parent.getChildAt(index - 1).id) : "";
}

function cellDiff(have: Fields, want: Fields): Fields {
  const diff: Fields = {};
  const names = new Set(Object.keys(have).concat(Object.keys(want)));
  names.forEach((name) => {
    if (name === "parent" || name === "value" || name === "xmlValue") return;
    if (same(have[name], want[name])) return;
    if (want[name] !== undefined) diff[name] = want[name];
    else if (name in REMOVED) diff[name] = REMOVED[name];
    else if (name !== "geometry") diff[name] = null;
  });
  if (want.xmlValue !== undefined) {
    if (!same(have.xmlValue, want.xmlValue)) diff.xmlValue = want.xmlValue;
  } else if (have.xmlValue !== undefined || !same(have.value, want.value)) {
    diff.value = want.value !== undefined ? want.value : null;
  }
  return diff;
}

function cellsPatch(page: Page, ids: Set<string>): Fields | null {
  const pageId = pageIdOf(page);
  const find = finder(page);
  const sorted = new Map<string, string[]>();
  const previousOf = (id: string, parentId: string): string => {
    if (!sorted.has(parentId)) sorted.set(parentId, roomChildren(pageId, parentId));
    const list = sorted.get(parentId)!;
    const index = list.indexOf(id);
    return index > 0 ? list[index - 1] : "";
  };
  const inserts: Fields[] = [];
  const removes: string[] = [];
  const updates: Record<string, Fields> = {};
  ids.forEach((id) => {
    const entry = cells.get(keyOf(pageId, id));
    const cell = find(id);
    if (!isMap(entry)) {
      if (cell && cell.parent) removes.push(id);
      return;
    }
    const want = fieldsOf(entry);
    const parentId = typeof want.parent === "string" ? want.parent : "";
    if (!cell) {
      if (!parentId) return;
      const json = Object.assign({}, want, { id, previous: previousOf(id, parentId) });
      inserts.push(json);
      return;
    }
    const diff = cellDiff(cellJson(cell), want);
    const actualParent = cell.parent ? String(cell.parent.id) : "";
    if (parentId && actualParent !== parentId) diff.parent = parentId;
    if (parentId) {
      const previous = previousOf(id, parentId);
      if (diff.parent !== undefined || prevSiblingId(cell) !== previous) diff.previous = previous;
    }
    if (Object.keys(diff).length) updates[id] = diff;
  });
  const result: Fields = {};
  if (inserts.length) result[window.EditorUi.DIFF_INSERT] = inserts;
  if (removes.length) result[window.EditorUi.DIFF_REMOVE] = removes;
  if (Object.keys(updates).length) result[window.EditorUi.DIFF_UPDATE] = updates;
  return Object.keys(result).length ? result : null;
}

function pageUpdate(page: Page): PageUpdate {
  const entry = pages.get(pageIdOf(page)) as YMap;
  const update: PageUpdate = {};
  const name = entry.get("name");
  if (typeof name === "string" && name !== page.getName()) update.name = name;
  const view = viewOf(page);
  const changed: Record<string, string> = {};
  entry.forEach((value, key) => {
    if (typeof value !== "string" || key.indexOf(VIEW) !== 0) return;
    const property = key.slice(VIEW.length);
    if (view[property] !== value) changed[property] = value;
  });
  if (Object.keys(changed).length) update.view = changed;
  return update;
}

function buildPatch(): Fields | null {
  const DIFF_INSERT = window.EditorUi.DIFF_INSERT;
  const DIFF_REMOVE = window.EditorUi.DIFF_REMOVE;
  const DIFF_UPDATE = window.EditorUi.DIFF_UPDATE;
  const list = ui!.pages || [];
  const local = new Map<string, Page>();
  list.forEach((page) => { local.set(pageIdOf(page), page); });
  const updates: Record<string, PageUpdate> = {};
  const inserts: { id: string; data: string; previous: string }[] = [];
  const removes: string[] = [];
  const skip = new Set<string>();
  if (pagesRemote) {
    pagesRemote = false;
    const order = roomPageIds();
    const inRoom = new Set(order);
    list.forEach((page) => {
      if (inRoom.has(pageIdOf(page))) return;
      removes.push(pageIdOf(page));
      skip.add(pageIdOf(page));
    });
    if (order.length) {
      const remaining = list.map(pageIdOf).filter((id) => !skip.has(id));
      const xmlDoc = window.mxUtils.createXmlDocument();
      let previous = "";
      order.forEach((id) => {
        const page = local.get(id);
        if (!page) {
          inserts.push({ id, data: window.mxUtils.getXml(pageNode(id, xmlDoc)), previous });
          skip.add(id);
        } else {
          const update = pageUpdate(page);
          const at = remaining.indexOf(id);
          if ((at > 0 ? remaining[at - 1] : "") !== previous) update.previous = previous;
          if (Object.keys(update).length) updates[id] = update;
        }
        previous = id;
      });
    } else {
      removes.length = 0;
    }
  }
  dirty.forEach((ids, pageId) => {
    const page = local.get(pageId);
    if (!page || skip.has(pageId)) return;
    const diff = cellsPatch(page, ids);
    if (!diff) return;
    if (!updates[pageId]) updates[pageId] = {};
    updates[pageId].cells = diff;
  });
  dirty.clear();
  const patch: Fields = {};
  if (inserts.length) patch[DIFF_INSERT] = inserts;
  if (removes.length) patch[DIFF_REMOVE] = removes;
  if (Object.keys(updates).length) patch[DIFF_UPDATE] = updates;
  return Object.keys(patch).length ? patch : null;
}

function flushRemote(): void {
  if (!bound || flushing) return;
  const patch = buildPatch();
  if (!patch) return;
  const editorUi = ui!;
  const file = editorUi.getCurrentFile();
  if (!file || typeof file.patch !== "function") return;
  flushing = true;
  const changed = (applying = new Set<DrawioCell>());
  try {
    file.patch([patch], null, false, false, true);
  } finally {
    applying = null;
    flushing = false;
  }
  editorUi.editor.setModified(false);
  if (changed.size) {
    const pageId = pageIdOf(currentPage());
    doc.transact(() => {
      changed.forEach((cell) => { syncCell(pageId, cell, null); });
    }, LOCAL);
  }
  paintSoon();
  if (dirty.size || pagesRemote) queueFlush();
}

function bind(): void {
  if (bound) return;
  bound = true;
  onLocalChange = null;
  ui!.editor.setModified(false);
  publishPresence();
  flushRemote();
}

function writeAll(): void {
  doc.transact(syncAll, LOCAL);
  ui!.editor.setModified(false);
}

function diagramXml(text: string): string {
  const trimmed = (text || "").trim();
  if (!trimmed) return "";
  if (trimmed.charAt(0) === "<") {
    const node = window.mxUtils.parseXml(trimmed).documentElement;
    if (node && node.nodeName.toLowerCase() === "svg") {
      const model = ui!.editor.extractGraphModel(node, true);
      return model ? window.mxUtils.getXml(model) : "";
    }
  }
  return trimmed;
}

function show(xml: string): Promise<void> {
  return loadDrawio(xml).then(() => {
    shown = true;
    ui!.editor.setModified(false);
    shownParts.resolve();
  });
}

function serialize(): Promise<string> {
  return shownParts.promise.then(() => {
    if (dirty.size || pagesRemote) flushRemote();
    return /\.svg$/i.test(fileName) ? ui!.getFileData(false, true) : ui!.getFileData(true);
  });
}

function loadFromFile(data: ArrayBuffer): Promise<void> {
  return drawioReady.promise.then(() => {
    if (shown) {
      writeAll();
      bind();
      return;
    }
    const text = new TextDecoder().decode(data);
    return show(diagramXml(text)).then(() => {
      writeAll();
      bind();
    });
  });
}

function showRoom(): Promise<void> {
  if (shown) {
    bind();
    return Promise.resolve();
  }
  return show(roomXml()).then(bind);
}

let opened: OpenedDocument | null = null;

function fileData(): string {
  return /\.svg$/i.test(fileName) ? ui!.getFileData(false, true) : ui!.getFileData(true);
}

function openWithKit(): Promise<void> {
  opened = openDocument(misty!, {
    extension: ".drawio",
    mime: "application/vnd.jgraph.mxfile",
    name: "Diagram",
    load: loadFromFile,
    serialize,
    current: fileData,
    show: (data) => show(diagramXml(new TextDecoder().decode(data))),
    opening: (fileRoom) => {
      room = fileRoom;
      watchRoom();
      watchPresence();
      room.onLost((error) => {
        bound = false;
        if (ui) ui.handleError({ message: "This diagram stopped being live: " + error.message });
      });
    },
    live: showRoom,
  });
  opened.onFile((file) => {
    fileName = file.name || fileName;
    fileFolder = file.folder;
  });
  onLocalChange = () => {
    if (opened) opened.changed();
  };
  return opened.ready;
}

const others = new Map<number, OtherView>();
let pointer: Point | null = null;
let pointerTimer: ReturnType<typeof setTimeout> | 0 = 0;
let paintQueued = false;

function toneColor(tone: AvatarTone | null | undefined): string {
  const tokens = misty && misty.theme ? object(misty.theme().tokens) : {};
  const key: AvatarTone = tone && TONES[tone] ? tone : "gray";
  const token = tokens["--color-avatar-" + key];
  return typeof token === "string" && token ? token : TONES[key];
}

function inkColor(): string {
  const tokens = misty && misty.theme ? object(misty.theme().tokens) : {};
  const token = tokens["--color-avatar-ink"];
  return typeof token === "string" && token ? token : INK;
}

function cursorFor(name: string, color: string): HTMLDivElement {
  const cursor = document.createElement("div");
  cursor.style.cssText =
    "position:absolute;left:0;top:0;pointer-events:none;display:none;z-index:3;transition:transform 90ms linear;";
  const ns = "http://www.w3.org/2000/svg";
  const arrow = document.createElementNS(ns, "svg");
  arrow.setAttribute("width", "14");
  arrow.setAttribute("height", "18");
  arrow.setAttribute("viewBox", "0 0 14 18");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", "M1 1 L1 15 L5 11.5 L8 17 L10.5 16 L7.5 10.5 L13 10.5 Z");
  path.setAttribute("fill", color);
  path.setAttribute("stroke", inkColor());
  path.setAttribute("stroke-width", "1");
  path.setAttribute("stroke-linejoin", "round");
  arrow.appendChild(path);
  cursor.appendChild(arrow);
  const label = document.createElement("div");
  label.textContent = name;
  label.style.cssText =
    "margin:-2px 0 0 12px;padding:2px 6px;border-radius:4px;font:12px/16px Inter,system-ui,sans-serif;" +
    "white-space:nowrap;max-width:180px;overflow:hidden;background:" + color + ";color:" + inkColor() + ";";
  cursor.appendChild(label);
  return cursor;
}

function clearOther(view: OtherView): void {
  view.highlights.forEach((highlight) => { highlight.destroy(); });
  view.highlights = [];
}

function dropOther(clientId: number): void {
  const view = others.get(clientId);
  if (!view) return;
  clearOther(view);
  if (view.cursor.parentNode) view.cursor.parentNode.removeChild(view.cursor);
  others.delete(clientId);
}

function paintPresence(): void {
  paintQueued = false;
  const liveRoom = room;
  const editorUi = ui;
  if (!liveRoom || !editorUi || !shown) return;
  const graph = editorUi.editor.graph;
  const model = graph.model;
  const here = pageIdOf(currentPage());
  const states = liveRoom.awareness.getStates();
  Array.from(others.keys()).forEach((clientId) => {
    if (!states.has(clientId)) dropOther(clientId);
  });
  const known = new Map<number, Peer>();
  peersOf(liveRoom).forEach((peer) => { known.set(peer.clientId, peer); });
  states.forEach((state: unknown, clientId: number) => {
    if (clientId === doc.clientID) return;
    const who: Identity | null = known.get(clientId) || liveRoom.identity(clientId);
    if (!who) {
      dropOther(clientId);
      return;
    }
    const color = toneColor(who.tone);
    let view = others.get(clientId);
    if (view && (view.name !== who.name || view.color !== color)) {
      dropOther(clientId);
      view = undefined;
    }
    if (!view) {
      view = { name: who.name, color, cursor: cursorFor(who.name, color), highlights: [] };
      others.set(clientId, view);
    }
    const other = view;
    const container = editorUi.diagramContainer || graph.container;
    if (other.cursor.parentNode !== container) container.appendChild(other.cursor);
    const fields = object(state);
    const drawio = object(fields.drawio || object(fields.presence).drawio);
    const onPage = drawio.page === here;
    const at = object(drawio.pointer);
    if (onPage && typeof at.x === "number" && typeof at.y === "number") {
      const translate = graph.view.translate;
      const scale = graph.view.scale;
      other.cursor.style.transform =
        "translate(" + Math.round((translate.x + at.x) * scale) + "px," + Math.round((translate.y + at.y) * scale) + "px)";
      other.cursor.style.display = "";
    } else {
      other.cursor.style.display = "none";
    }
    clearOther(other);
    const selection: unknown = drawio.selection;
    if (!onPage || !Array.isArray(selection)) return;
    selection.slice(0, MAX_SELECTION).forEach((id: unknown) => {
      if (typeof id !== "string") return;
      const cell = model.getCell(id);
      const cellState = cell ? graph.view.getState(cell) : null;
      if (!cellState) return;
      const highlight = new window.mxCellHighlight(graph, color, 3, false);
      highlight.opacity = 80;
      highlight.highlight(cellState);
      other.highlights.push(highlight);
    });
  });
}

function paintSoon(): void {
  if (paintQueued) return;
  paintQueued = true;
  Promise.resolve().then(paintPresence);
}

function publishPresence(): void {
  pointerTimer = 0;
  if (!room || !ui || !shown) return;
  const graph = ui.editor.graph;
  const selection = graph.getSelectionCells().slice(0, MAX_SELECTION).map((cell) => String(cell.id));
  room.awareness.setLocalStateField("drawio", {
    page: pageIdOf(currentPage()),
    pointer,
    selection,
  });
}

function publishSoon(): void {
  if (pointerTimer) return;
  pointerTimer = setTimeout(publishPresence, POINTER_EVERY_MS);
}

function watchPresence(): void {
  room!.awareness.on("change", paintSoon);
  editor.promise.then(() => {
    const editorUi = ui!;
    const graph = editorUi.editor.graph;
    const pointOf = (mouse: GraphMouseEvent): Point => {
      const offset = window.mxUtils.getOffset(graph.container);
      const translate = graph.view.translate;
      const scale = graph.view.scale;
      return {
        x: Math.round((mouse.getX() - offset.x + graph.container.scrollLeft) / scale - translate.x),
        y: Math.round((mouse.getY() - offset.y + graph.container.scrollTop) / scale - translate.y),
      };
    };
    graph.addMouseListener({
      mouseDown() {},
      mouseMove(sender, mouse) {
        pointer = pointOf(mouse);
        publishSoon();
      },
      mouseUp(sender, mouse) {
        pointer = pointOf(mouse);
        publishSoon();
      },
    });
    graph.container.addEventListener("pointerleave", () => {
      pointer = null;
      publishSoon();
    });
    graph.getSelectionModel().addListener(window.mxEvent.CHANGE, publishSoon);
    editorUi.editor.addListener("pageSelected", () => {
      publishPresence();
      paintSoon();
    });
    [window.mxEvent.SCALE, window.mxEvent.TRANSLATE, window.mxEvent.SCALE_AND_TRANSLATE].forEach((name) => {
      graph.view.addListener(name, paintSoon);
    });
    graph.model.addListener(window.mxEvent.CHANGE, paintSoon);
  });
}

function followTheme(): void {
  const apply = (theme: Theme): void => {
    if (ui && typeof ui.setDarkMode === "function" && theme && (theme.mode === "dark" || theme.mode === "light")) {
      ui.setDarkMode(theme.mode === "dark");
    }
  };
  apply(misty!.theme());
  misty!.onTheme(apply);
}

function start(): void {
  const connected = Promise.resolve().then(() => connect({ applyTheme: false }).catch(() => null));
  Promise.all([editor.promise, drawioReady.promise, connected])
    .then((results) => {
      ui = results[0];
      misty = results[2];
      ui.editor.graph.model.addListener(window.mxEvent.CHANGE, onModelChange);
      if (!misty) return show("");
      followTheme();
      const fileId = object(misty.route().params).file;
      const blank = typeof fileId !== "string" || !fileId ? show("") : Promise.resolve();
      return blank.then(() => openWithKit());
    })
    .catch((error: unknown) => {
      const message = object(error).message;
      if (ui) ui.handleError({ message: "The diagram couldn't be opened: " + (error && message ? message : error) });
    });
  editor.promise.then((found) => { ui = found; });
}

start();

function needEditor(): EditorUi {
  if (!ui || !shown) throw new Error("draw.io is still opening the diagram. Try again in a moment.");
  return ui;
}

function pageFor(name: unknown): Page {
  const editorUi = needEditor();
  if (name === undefined || name === null || name === "") return editorUi.currentPage;
  const list = editorUi.pages || [];
  for (let index = 0; index < list.length; index++) {
    if (list[index].getId() === name || list[index].getName() === name) return list[index];
  }
  throw new Error("This diagram has no page called " + name + ". Read the diagram to see its pages.");
}

function goTo(name: unknown): Page {
  const page = pageFor(name);
  if (page && page !== ui!.currentPage) ui!.selectPage(page);
  return page;
}

function plainText(cell: DrawioCell): string {
  const graph = ui!.editor.graph;
  const value = graph.convertValueToString(cell);
  if (value == null) return "";
  const label = String(value);
  if (!graph.isHtmlLabel(cell)) return label;
  const parsed = new DOMParser().parseFromString(label.replace(/<br\s*\/?>/gi, "\n"), "text/html");
  return parsed.body ? parsed.body.textContent || "" : label;
}

function labelValue(cell: DrawioCell | null, style: string | null, text: unknown): unknown {
  const html = /(^|;)html=1(;|$)/.test(style || "");
  if (!html) return text;
  return window.mxUtils.htmlEntities(String(text), false).replace(/\n/g, "<br>");
}

function kindOf(cell: DrawioCell, model: GraphModel): CellKind {
  const parent = model.getParent(cell);
  if (parent && model.getParent(parent) == null) return "layer";
  if (model.isEdge(cell)) return "edge";
  if (model.isVertex(cell)) return model.getChildCount(cell) > 0 ? "group" : "vertex";
  return "cell";
}

function describe(cell: DrawioCell, model: GraphModel, pageId: string): DrawioObject {
  const parent = model.getParent(cell);
  const result: DrawioObject = { id: String(cell.id), type: kindOf(cell, model), page: pageId };
  const text = plainText(cell);
  if (text) result.text = text;
  if (cell.style) result.style = cell.style;
  if (parent) result.group = String(parent.id);
  const geometry = model.getGeometry(cell);
  if (geometry && result.type !== "edge" && result.type !== "layer") {
    result.x = geometry.x;
    result.y = geometry.y;
    result.width = geometry.width;
    result.height = geometry.height;
  }
  if (cell.source) result.from = String(cell.source.id);
  if (cell.target) result.to = String(cell.target.id);
  return result;
}

function readDiagram(input: DrawioReadInput): DrawioRead {
  const editorUi = needEditor();
  const page = pageFor(input.page);
  const root = rootOf(page)!;
  const model = page === editorUi.currentPage ? editorUi.editor.graph.model : new window.mxGraphModel(root);
  const pageId = pageIdOf(page);
  const list: DrawioObject[] = [];
  walk(root, (cell) => {
    if (cell !== root) list.push(describe(cell, model, pageId));
  });
  const result: DrawioRead = {
    objects: list,
    file: fileName || null,
    pages: (editorUi.pages || []).map((each) => ({ id: each.getId(), name: each.getName(), current: each === editorUi.currentPage })),
    page: pageId,
  };
  if (page === editorUi.currentPage) {
    result.selection = editorUi.editor.graph.getSelectionCells().map((cell) => String(cell.id));
  }
  if (input.xml === true) {
    result.xml = window.mxUtils.getXml(new window.mxCodec(window.mxUtils.createXmlDocument()).encode(model));
  }
  return result;
}

function insertPoint(graph: Graph): Point {
  if (typeof graph.getFreeInsertPoint === "function") {
    const free = graph.getFreeInsertPoint();
    if (free) return { x: free.x, y: free.y };
  }
  return { x: 40, y: 40 };
}

function finish(graph: Graph, inserted: DrawioCell[]): void {
  if (!inserted.length) return;
  graph.setSelectionCells(inserted);
  graph.scrollCellToVisible(inserted[0]);
}

function isEdgeItem(item: Fields): boolean {
  return item.type === "edge" || (item.type === undefined && Boolean(item.from || item.to));
}

function addCells(input: DrawioAddInput): DrawioAdded {
  const editorUi = needEditor();
  goTo(input.page);
  const graph = editorUi.editor.graph;
  const model = graph.model;
  if (typeof input.xml === "string" && input.xml.trim()) {
    const parsed = editorUi.stringToCells(input.xml);
    if (!parsed.length) throw new Error("That XML has no draw.io cells in it. Give mxCell elements, as canvas_read's xml shows them, or use objects instead.");
    const origin = insertPoint(graph);
    const bounds = graph.getBoundingBoxFromGeometry(parsed, true);
    const dx = typeof input.x === "number" ? input.x : origin.x;
    const dy = typeof input.y === "number" ? input.y : origin.y;
    const imported = graph.importCells(parsed, bounds ? dx - bounds.x : dx, bounds ? dy - bounds.y : dy, graph.getDefaultParent());
    finish(graph, imported);
    return { ids: imported.map((cell) => String(cell.id)) };
  }
  const items: unknown[] = Array.isArray(input.objects) ? input.objects : [];
  if (!items.length) throw new Error("Give the shapes and connectors to add as objects, or draw.io XML as xml.");
  const made = new Map<string, DrawioCell>();
  const added: DrawioCell[] = [];
  const start = insertPoint(graph);
  const cursor = { x: start.x, y: start.y };
  const lookup = (id: unknown): DrawioCell | null | undefined => {
    if (typeof id !== "string" || !id) return null;
    return made.get(id) || model.getCell(id);
  };
  model.beginUpdate();
  try {
    items.forEach((raw) => {
      const item = object(raw);
      if (!isEdgeItem(item)) {
        const style = typeof item.style === "string" ? item.style : VERTEX_STYLE;
        const width = typeof item.width === "number" ? item.width : 120;
        const height = typeof item.height === "number" ? item.height : 60;
        const x = typeof item.x === "number" ? item.x : cursor.x;
        const y = typeof item.y === "number" ? item.y : cursor.y;
        if (typeof item.x !== "number") cursor.x += width + 40;
        const vertex = graph.insertVertex(
          lookup(item.group) || graph.getDefaultParent(),
          typeof item.id === "string" && item.id && !model.getCell(item.id) ? item.id : null,
          labelValue(null, style, item.text == null ? "" : item.text),
          x,
          y,
          width,
          height,
          style,
        );
        if (typeof item.id === "string" && item.id) made.set(item.id, vertex);
        added.push(vertex);
      }
    });
    items.forEach((raw) => {
      const item = object(raw);
      if (!isEdgeItem(item)) return;
      const style = typeof item.style === "string" ? item.style : EDGE_STYLE;
      const source = lookup(item.from);
      const target = lookup(item.to);
      if (!source) throw new Error("There's no object " + (item.from || "given") + " for the connector's from. Give the id of an object on the page or of a shape in this call.");
      if (!target) throw new Error("There's no object " + (item.to || "given") + " for the connector's to. Give the id of an object on the page or of a shape in this call.");
      const edge = graph.insertEdge(
        lookup(item.group) || graph.getDefaultParent(),
        typeof item.id === "string" && item.id && !model.getCell(item.id) ? item.id : null,
        labelValue(null, style, item.text == null ? "" : item.text),
        source,
        target,
        style,
      );
      if (typeof item.id === "string" && item.id) made.set(item.id, edge);
      added.push(edge);
    });
  } finally {
    model.endUpdate();
  }
  finish(graph, added);
  const given: Record<string, string> = {};
  made.forEach((cell, asked) => { given[asked] = String(cell.id); });
  return { ids: added.map((cell) => String(cell.id)), given };
}

function changeCells(input: DrawioChangeInput): DrawioChanged {
  const editorUi = needEditor();
  goTo(input.page);
  const graph = editorUi.editor.graph;
  const model = graph.model;
  const changes: unknown[] = Array.isArray(input.changes) ? input.changes : [];
  if (!changes.length) throw new Error("Give the changes to make, each with the id of its object from canvas_read.");
  const changed: string[] = [];
  const missing: string[] = [];
  model.beginUpdate();
  try {
    changes.forEach((raw) => {
      const change = object(raw);
      const cell = typeof change.id === "string" ? model.getCell(change.id) : null;
      if (!cell) {
        missing.push(String(change.id));
        return;
      }
      if (typeof change.style === "string") model.setStyle(cell, change.style);
      const styles = object(change.set_style);
      Object.keys(styles).forEach((key) => {
        const value = styles[key];
        graph.setCellStyles(key, value === null || value === undefined ? null : String(value), [cell]);
      });
      if (change.text !== undefined) {
        const text = change.text == null ? "" : String(change.text);
        if (window.mxUtils.isNode(cell.value)) graph.setAttributeForCell(cell, "label", labelValue(cell, cell.style, text));
        else model.setValue(cell, labelValue(cell, cell.style, text));
      }
      const moves = (["x", "y", "width", "height"] as const).filter((key) => typeof change[key] === "number");
      if (moves.length && model.getGeometry(cell)) {
        const geometry = model.getGeometry(cell)!.clone();
        moves.forEach((key) => {
          const value = change[key];
          if (typeof value === "number") geometry[key] = value;
        });
        model.setGeometry(cell, geometry);
      }
      if (change.from !== undefined) model.setTerminal(cell, change.from ? model.getCell(change.from) : null, true);
      if (change.to !== undefined) model.setTerminal(cell, change.to ? model.getCell(change.to) : null, false);
      if (typeof change.group === "string") {
        const parent = model.getCell(change.group);
        if (!parent) throw new Error("There's no object " + change.group + " to move " + change.id + " into as its group. Read the diagram for its groups and layers.");
        model.add(parent, cell);
      }
      changed.push(String(cell.id));
    });
  } finally {
    model.endUpdate();
  }
  return missing.length ? { changed, missing } : { changed };
}

function removeCells(input: DrawioRemoveInput): DrawioRemoved {
  const editorUi = needEditor();
  goTo(input.page);
  const graph = editorUi.editor.graph;
  const model = graph.model;
  const ids: unknown[] = Array.isArray(input.ids) ? input.ids : [];
  const found: DrawioCell[] = [];
  const missing: string[] = [];
  ids.forEach((id) => {
    const cell = typeof id === "string" ? model.getCell(id) : null;
    if (cell && cell !== model.getRoot()) found.push(cell);
    else missing.push(String(id));
  });
  if (!found.length) throw new Error("None of those objects are on this page. Read the diagram for their ids, or give the page they are on.");
  const removed = graph.removeCells(found, input.include_edges !== false) || found;
  const result: DrawioRemoved = { removed: removed.map((cell) => String(cell.id)) };
  if (missing.length) result.missing = missing;
  return result;
}

function addMermaid(input: MermaidInput, agent: AgentInRoom | null): Promise<DrawioAdded> {
  const editorUi = needEditor();
  goTo(input.page);
  const text = typeof input.mermaid === "string" ? input.mermaid.trim() : "";
  if (!text) throw new Error("Give the diagram in Mermaid, as mermaid.");
  const EditorUi = window.EditorUi;
  const ready = EditorUi.isMermaidSupported()
    ? Promise.resolve()
    : new Promise<void>((resolve, reject) => { editorUi.loadMermaid(resolve, reject); });
  return ready
    .then(() => {
      if (!EditorUi.isMermaidSupported()) throw new Error("draw.io's Mermaid converter isn't available here.");
      const version = typeof EditorUi.getInsertMermaidVersion === "function" ? EditorUi.getInsertMermaidVersion() : null;
      return new Promise<string>((resolve, reject) => {
        editorUi.parseMermaidDiagram(
          text,
          null,
          (xml) => {
            const wrapper = window.mxMermaidToDrawio && window.mxMermaidToDrawio.wrapGroup;
            if (typeof wrapper === "function") {
              xml = wrapper(xml, text, EditorUi.getInsertMermaidConfig(), version != null ? { version } : null);
            }
            resolve(xml);
          },
          (error) => {
            const message = object(error).message;
            reject(new Error(error && message ? String(message) : "draw.io couldn't read that Mermaid."));
          },
          null,
          version,
        );
      });
    })
    .then((xml) => {
      const graph = editorUi.editor.graph;
      const parsed = editorUi.stringToCells(xml);
      if (!parsed.length) throw new Error("That Mermaid made no shapes. Check it starts with its kind, such as flowchart TD.");
      const origin = insertPoint(graph);
      const x = typeof input.x === "number" ? input.x : origin.x;
      const y = typeof input.y === "number" ? input.y : origin.y;
      const bounds = graph.getBoundingBoxFromGeometry(parsed, true);
      return asAgent(agent, () => {
        const imported = graph.importCells(parsed, bounds ? x - bounds.x : x, bounds ? y - bounds.y : y, graph.getDefaultParent());
        finish(graph, imported);
        return { ids: imported.map((cell) => String(cell.id)) };
      });
    });
}

function baseName(): string {
  const name = fileName || "Diagram";
  return name.replace(/\.drawio\.svg$/i, "").replace(/\.(drawio|svg|xml)$/i, "") || "Diagram";
}

function bytesOfDataUri(uri: string): Uint8Array {
  const comma = uri.indexOf(",");
  if (comma < 0) throw new Error("draw.io returned no picture.");
  const head = uri.slice(0, comma);
  const body = uri.slice(comma + 1);
  if (/;base64$/i.test(head)) {
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }
  return new TextEncoder().encode(decodeURIComponent(body));
}

function exportDiagram(input: ExportInput): Promise<ExportResult> {
  const editorUi = needEditor();
  const format = input.format === "png" || input.format === "drawio" ? input.format : "svg";
  goTo(input.page);
  let made: Promise<Exported>;
  if (format === "drawio") {
    made = Promise.resolve({
      bytes: new TextEncoder().encode(editorUi.getFileData(true)),
      mime: "application/vnd.jgraph.mxfile",
      extension: ".drawio",
    });
  } else {
    made = ask("export", { format: format === "png" ? "xmlpng" : "xmlsvg", currentPage: true, border: 10 }).then((reply) => {
      if (typeof reply.data !== "string") throw new Error("draw.io returned no picture.");
      return {
        bytes: bytesOfDataUri(reply.data),
        mime: format === "png" ? "image/png" : "image/svg+xml",
        extension: format === "png" ? ".png" : ".svg",
      };
    });
  }
  return made.then((result): ExportResult | Promise<ExportResult> => {
    const requested = typeof input.name === "string" && input.name.trim() ? input.name.trim() : baseName();
    const name = requested.toLowerCase().endsWith(result.extension) ? requested : requested + result.extension;
    if (!misty) {
      if (format === "png") throw new Error("This copy of draw.io isn't in a Space, so the picture can't be saved. Export as svg or drawio instead.");
      return { name, content: new TextDecoder().decode(result.bytes) };
    }
    const options: SaveOptions = { name, mime: result.mime, data: result.bytes };
    if (fileFolder) options.folder = fileFolder;
    return misty.files.save(options).then((file) => ({ file: { id: file.id, name: file.name } }));
  });
}

function agentFor(context: unknown): AgentInRoom | null {
  if (!bound || !room) return null;
  const agent = agentOfCall(context);
  if (!agent) return null;
  return joinAsAgent(room, agent, {
    scope: (mirror) => [mirror.getMap(CELLS), mirror.getMap(PAGES)],
  });
}

function idsOf(result: unknown): string[] {
  const found = object(result);
  const ids = ([] as unknown[]).concat(found.ids || [], found.changed || []);
  return ids.filter((id): id is string => typeof id === "string").slice(0, MAX_SELECTION);
}

function asAgent<T>(agent: AgentInRoom | null, run: () => T): T {
  if (!agent) return run();
  const history = ui!.editor.undoManager;
  const start = history.indexOfNextAdd;
  const kept = { doc, cells, pages };
  doc = agent.doc;
  cells = doc.getMap(CELLS);
  pages = doc.getMap(PAGES);
  let result: T;
  try {
    result = run();
  } finally {
    doc = kept.doc;
    cells = kept.cells;
    pages = kept.pages;
    if (history.history.length > start) {
      history.history.splice(start);
      history.indexOfNextAdd = history.history.length;
      history.fireEvent(new window.mxEventObject(window.mxEvent.CLEAR));
    }
  }
  agent.setPresence({ drawio: { page: pageIdOf(currentPage()), selection: idsOf(result) } });
  return result;
}

function settle<T>(run: () => T | Promise<T>): Promise<T> {
  try {
    return Promise.resolve(run());
  } catch (error) {
    return Promise.reject(error);
  }
}

function properties(schema: JsonSchema): Fields {
  return object(schema.properties);
}

function extend(schema: JsonSchema, added: JsonSchema, more: JsonSchema = {}): JsonSchema {
  return { ...schema, ...more, properties: { ...properties(schema), ...added } };
}

function itemsOf(schema: JsonSchema, field: string): JsonSchema {
  return object(object(properties(schema)[field]).items);
}

function withItems(schema: JsonSchema, field: string, items: JsonSchema, more: JsonSchema = {}): JsonSchema {
  return { ...object(properties(schema)[field]), ...more, items };
}

const PAGE: JsonSchema = { type: "string", description: "A page's id or name; the current page when left out." };
const MISSING: JsonSchema = { type: "array", items: { type: "string" }, description: "Ids given that aren't on the page." };
const CHANGE_HINTS = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

const READ_OBJECT = extend(itemsOf(CANVAS_SPECS.read.outputSchema, "objects"), {
  type: {
    type: "string",
    enum: ["layer", "vertex", "group", "edge", "cell"],
    description: "What it is: a layer, a shape (vertex), a shape holding others (group), a connector (edge) or another cell.",
  },
  text: { type: "string", description: "Its label, as plain text." },
  style: { type: "string", description: "Its draw.io style string, such as \"rounded=1;whiteSpace=wrap;html=1;\"." },
  group: { type: "string", description: "The group or layer it is in." },
  from: { type: "string", description: "For a connector: the object it starts at." },
  to: { type: "string", description: "For a connector: the object it ends at." },
  page: { type: "string", description: "The id of the page it is on." },
});

const ADD_OBJECT = extend(itemsOf(CANVAS_SPECS.add.inputSchema, "objects"), {
  id: { type: "string", description: "An id to give it, so connectors in this call can name it in from and to." },
  type: { type: "string", enum: ["vertex", "edge"], description: "A shape (vertex) or a connector (edge); a connector when it has from or to." },
  text: { type: "string", description: "Its label." },
  style: { type: "string", description: "A draw.io style string, such as \"ellipse;whiteSpace=wrap;html=1;\"; a rounded box when left out." },
  x: { type: "number", description: "Its left edge; where there's room when left out." },
  y: { type: "number", description: "Its top edge; where there's room when left out." },
  width: { type: "number", description: "Its width; 120 when left out." },
  height: { type: "number", description: "Its height; 60 when left out." },
  group: { type: "string", description: "A group or layer to put it in." },
  from: { type: "string", description: "For a connector: the id of the object it starts at, on the page or in this call." },
  to: { type: "string", description: "For a connector: the id of the object it ends at, on the page or in this call." },
});

const CHANGE_OBJECT = extend(itemsOf(CANVAS_SPECS.change.inputSchema, "changes"), {
  id: { type: "string", description: "The object's id, from canvas_read." },
  text: { type: "string", description: "Its new label." },
  style: { type: "string", description: "A whole new draw.io style string." },
  set_style: {
    type: "object",
    additionalProperties: { type: ["string", "number", "null"] },
    description: "Single draw.io style keys to set, such as {\"fillColor\": \"#dae8fc\"}; null removes one.",
  },
  x: { type: "number", description: "Its new left edge." },
  y: { type: "number", description: "Its new top edge." },
  width: { type: "number", description: "Its new width." },
  height: { type: "number", description: "Its new height." },
  from: { type: ["string", "null"], description: "For a connector: the object it now starts at, or null for none." },
  to: { type: ["string", "null"], description: "For a connector: the object it now ends at, or null for none." },
  group: { type: "string", description: "The group or layer to move it into." },
});

const read: Verb<DrawioReadInput, DrawioRead> = {
  description:
    "Read the open diagram: its pages, and the objects of one page (the current one unless page is given), each with its id, type (layer, vertex, group or edge), text, draw.io style, group, position and size, and the from and to of connectors, plus what the person has selected. Pass xml: true for the page's draw.io XML as well.",
  inputSchema: extend(CANVAS_SPECS.read.inputSchema, {
    page: PAGE,
    xml: { type: "boolean", description: "Also return the page's draw.io XML." },
  }),
  outputSchema: extend(
    CANVAS_SPECS.read.outputSchema,
    {
      objects: withItems(CANVAS_SPECS.read.outputSchema, "objects", READ_OBJECT),
      selection: { type: "array", items: { type: "string" }, description: "The ids the person has selected, on the current page." },
      file: { type: ["string", "null"], description: "The Space file's name." },
      page: { type: "string", description: "The id of the page read." },
      xml: { type: "string", description: "The page's draw.io XML, with xml: true." },
    },
    { required: ["objects", "file", "pages", "page"] },
  ),
  phrase: "Read the diagram",
  execute: (input) => settle(() => readDiagram(input)),
};

const add: Verb<DrawioAddInput, DrawioAdded> = {
  description:
    "Add shapes and connectors to a page of the diagram, as one change the person can undo. Give objects: shapes (vertex) with text, x, y, width, height and a draw.io style (such as \"ellipse;whiteSpace=wrap;html=1;\"), and connectors (edge) with from and to (ids of objects on the page or of shapes in this same call). Or give xml: draw.io XML of cells to insert. Shapes without a position go where there's room.",
  inputSchema: extend(
    CANVAS_SPECS.add.inputSchema,
    {
      objects: withItems(CANVAS_SPECS.add.inputSchema, "objects", ADD_OBJECT, { description: "The shapes and connectors to add." }),
      xml: { type: "string", description: "draw.io XML of cells to insert instead of objects." },
      x: { type: "number", description: "With xml: where its top left corner goes." },
      y: { type: "number", description: "With xml: where its top left corner goes." },
      page: PAGE,
    },
    { required: [] },
  ),
  outputSchema: extend(CANVAS_SPECS.add.outputSchema, {
    given: { type: "object", additionalProperties: { type: "string" }, description: "Each id asked for in objects, with the id it was given." },
  }),
  phrase: "Added shapes to the diagram",
  execute: (input, options) => settle(() => asAgent(agentFor(options), () => addCells(input))),
};

const change: Verb<DrawioChangeInput, DrawioChanged> = {
  description:
    "Change objects of the diagram by id, as one change the person can undo: new text, a whole draw.io style, single style keys (set_style, null removes a key, such as {\"fillColor\": \"#dae8fc\"}), position and size, a connector's from or to, or the group or layer an object is in. Read the diagram first for the ids.",
  inputSchema: extend(CANVAS_SPECS.change.inputSchema, {
    changes: withItems(CANVAS_SPECS.change.inputSchema, "changes", CHANGE_OBJECT, { description: "The changes, one per object." }),
    page: PAGE,
  }),
  outputSchema: extend(CANVAS_SPECS.change.outputSchema, { missing: MISSING }),
  phrase: "Changed the diagram",
  execute: (input, options) => settle(() => asAgent(agentFor(options), () => changeCells(input))),
};

const remove: Verb<DrawioRemoveInput, DrawioRemoved> = {
  description:
    "Remove objects from the diagram by id, as one change the person can undo. Connectors attached to a removed shape go with it unless include_edges is false.",
  inputSchema: extend(CANVAS_SPECS.remove.inputSchema, {
    include_edges: { type: "boolean", description: "Whether connectors attached to a removed shape go with it; true when left out." },
    page: PAGE,
  }),
  outputSchema: extend(CANVAS_SPECS.remove.outputSchema, { missing: MISSING }),
  phrase: "Removed from the diagram",
  execute: (input, options) => settle(() => asAgent(agentFor(options), () => removeCells(input))),
};

const undo: Verb<Record<string, never>, Undone> = {
  description: "Take back your own last change to the diagram, leaving everyone else's as they are.",
  phrase: "Undid its last change",
  execute: (_input, options) =>
    settle(() => {
      const agent = agentFor(options);
      if (!agent) throw new Error("Only a live diagram keeps each agent's own changes to undo. Put it back with canvas_change, canvas_add or canvas_remove instead.");
      return { undone: agent.undo() };
    }),
};

const canvas: CanvasTools = { read, add, change, remove, undo };

const mermaid: PageTool<MermaidInput> = {
  name: "add_mermaid",
  description:
    "Add a diagram written in Mermaid (a flowchart, sequence, class, state or ER diagram and the rest) to a page, turned into editable draw.io shapes by draw.io's own converter, as one change the person can undo.",
  inputSchema: {
    type: "object",
    properties: {
      mermaid: { type: "string", description: "The diagram in Mermaid." },
      x: { type: "number", description: "Where its top left corner goes; where there's room when left out." },
      y: { type: "number", description: "Where its top edge goes; where there's room when left out." },
      page: PAGE,
    },
    required: ["mermaid"],
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    properties: { ids: { type: "array", items: { type: "string" }, description: "The ids of the objects added." } },
    required: ["ids"],
    additionalProperties: false,
  },
  annotations: CHANGE_HINTS,
  phrase: "Added a Mermaid diagram",
  execute: (input, options) => settle(() => addMermaid(input, agentFor(options))),
};

const exporter: PageTool<ExportInput> = {
  name: "export",
  description:
    "Export a page of the diagram into the Space's files, beside the diagram: svg or png (both keep the diagram inside them, so draw.io can open them again), or drawio for a copy of the whole file. Returns the saved file.",
  inputSchema: {
    type: "object",
    properties: {
      format: { type: "string", enum: ["svg", "png", "drawio"], description: "The file's kind; svg when left out." },
      name: { type: "string", description: "The file's name; the diagram's own name when left out." },
      page: PAGE,
    },
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    description: "The saved file, or when draw.io isn't in a Space the file's name and its text.",
    properties: {
      file: {
        type: "object",
        properties: { id: { type: "string" }, name: { type: "string" } },
        required: ["id", "name"],
      },
      name: { type: "string" },
      content: { type: "string" },
    },
    additionalProperties: false,
  },
  annotations: CHANGE_HINTS,
  phrase: "Exported the diagram",
  execute: (input) => settle(() => exportDiagram(input)),
};

provideCanvas(canvas, [mermaid, exporter]).catch(() => {});
