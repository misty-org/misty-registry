import { agentOfCall, connect, joinAsAgent, openDocument } from "@misty/sdk";
import type { AgentInRoom, FileRoom, JsonSchema, Misty, OpenedDocument, Undone, Verb } from "@misty/sdk";
import { peersOf, provideScene, SCENE_SPECS } from "@misty/sdk/scene";
import type { SceneAddInput, SceneChangeInput, SceneIdsInput, SceneObject, SceneRead, SceneTools } from "@misty/sdk/scene";

type YDoc = FileRoom["doc"];

type Vector3Tuple = [number, number, number];

interface Vector3 {
  x: number;
  y: number;
  z: number;
  toArray(): number[];
  fromArray(array: number[]): Vector3;
  clone(): Vector3;
  copy(vector: Vector3): Vector3;
  project(camera: object): Vector3;
}

interface Euler {
  x: number;
  y: number;
  z: number;
  set(x: number, y: number, z: number): Euler;
  clone(): Euler;
  copy(euler: Euler): Euler;
}

interface Color {
  getHexString(): string;
  set(value: string): Color;
  clone(): Color;
  copy(color: Color): Color;
}

interface Geometry {
  type: string;
  dispose(): void;
}

interface Material {
  color?: Color;
  depthTest?: boolean;
  transparent?: boolean;
}

interface NodeJson {
  children?: NodeJson[];
  [field: string]: unknown;
}

interface ObjectJson {
  object?: NodeJson;
  [field: string]: unknown;
}

interface ThreeNode {
  uuid: string;
  type: string;
  name: string;
  parent: ThreeNode | null;
  children: ThreeNode[];
  position: Vector3;
  rotation: Euler;
  scale: Vector3;
  visible: boolean;
  isObject3D?: boolean;
  isScene?: boolean;
  isLight?: boolean;
  color?: Color;
  geometry?: Geometry;
  material?: Material;
  toJSON(): ObjectJson;
  traverse(callback: (node: ThreeNode) => void): void;
  add(node: ThreeNode): void;
  remove(node: ThreeNode): void;
}

interface SceneNode extends ThreeNode {
  background: unknown;
  environment: unknown;
  fog: unknown;
  backgroundBlurriness: number;
  backgroundIntensity: number;
  userData: unknown;
}

interface BoxHelper extends ThreeNode {
  material: Material;
  update(): void;
}

interface Box3 {
  min: Vector3;
  max: Vector3;
  setFromObject(node: ThreeNode): Box3;
  isEmpty(): boolean;
}

type LightOf = new (color: number, intensity: number) => ThreeNode;

interface ThreeLib {
  ObjectLoader: new () => { parse(json: unknown): ThreeNode };
  Scene: new () => SceneNode;
  Mesh: new (geometry: Geometry, material: Material) => ThreeNode;
  MeshStandardMaterial: new () => Material;
  BoxGeometry: new (width: number, height: number, depth: number) => Geometry;
  SphereGeometry: new (radius: number, widthSegments: number, heightSegments: number) => Geometry;
  CylinderGeometry: new (radiusTop: number, radiusBottom: number, height: number, radialSegments: number) => Geometry;
  ConeGeometry: new (radius: number, height: number, radialSegments: number) => Geometry;
  TorusGeometry: new (radius: number, tube: number, radialSegments: number, tubularSegments: number) => Geometry;
  PlaneGeometry: new (width: number, height: number) => Geometry;
  PointLight: LightOf;
  DirectionalLight: LightOf;
  AmbientLight: LightOf;
  SpotLight: LightOf;
  BoxHelper: new (node: ThreeNode, color: string) => BoxHelper;
  Box3: new () => Box3;
  Vector3: new (x: number, y: number, z: number) => Vector3;
  MathUtils: { DEG2RAD: number };
}

interface Signal<Args extends unknown[]> {
  add(listener: (...args: Args) => void): void;
  dispatch(...args: Args): void;
}

interface EditorSignals {
  objectChanged: Signal<[ThreeNode]>;
  objectSelected: Signal<[ThreeNode | null]>;
  materialChanged: Signal<[ThreeNode, number]>;
  sceneGraphChanged: Signal<[]>;
  sceneRendered: Signal<[]>;
  cameraChanged: Signal<[object]>;
}

interface EditorStorage {
  get(callback: (data: unknown) => void): void;
  set(...args: unknown[]): unknown;
}

interface Editor {
  signals: EditorSignals;
  scene: SceneNode;
  selected: ThreeNode | null;
  sceneHelpers: ThreeNode;
  viewportCamera: object;
  storage?: EditorStorage;
  objectByUuid(uuid: string): ThreeNode | undefined;
  addObject(node: ThreeNode, parent?: ThreeNode, index?: number): void;
  removeObject(node: ThreeNode): void;
  select(node: ThreeNode | null): void;
  clear(): void;
  setScene(scene: SceneNode): void;
}

interface Place {
  parent: string | null;
  index: number;
}

interface Found {
  places: Record<string, string>;
  nodes: Record<string, ThreeNode>;
}

interface PeerMark {
  box: BoxHelper;
  tag: HTMLDivElement;
  node: ThreeNode;
  name: string;
}

interface Snapshot {
  position: Vector3;
  rotation: Euler;
  scale: Vector3;
  name: string;
  visible: boolean;
  color: Color | null;
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(reason: unknown): void;
}

const OBJECTS = "three:objects";
const PLACES = "three:places";
const EXTENSION = ".three";
const MIME = "application/json";
const LOCAL = { three: true };

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  promise.catch(() => {});
  return { promise, resolve, reject };
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function parse(text: unknown): unknown {
  if (typeof text !== "string") return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const editorReady = deferred<Editor>();
const spaceDecided = deferred<boolean>();
let editor: Editor | null = null;
let misty: Misty | null = null;
let room: FileRoom | null = null;
let doc: YDoc | null = null;
let bound = false;
let applying = false;
const known = new Map<string, string>();
let onLocalChange: (() => void) | null = null;
let fileName = "";

function gateStorage(found: Editor): void {
  const storage = found.storage;
  if (!storage) return;
  const get = storage.get;
  const set = storage.set;
  storage.get = (callback) => {
    spaceDecided.promise.then((inSpace) => {
      if (inSpace) callback(undefined);
      else get.call(storage, callback);
    });
  };
  storage.set = (...args: unknown[]) => {
    if (misty) return;
    return set.apply(storage, args);
  };
}

function looksLikeEditor(value: unknown): value is Editor {
  if (!value) return false;
  const found = value as { signals?: unknown; scene?: unknown };
  return Boolean(found.signals && found.scene);
}

function capture(): void {
  let held: unknown;
  try {
    Object.defineProperty(window, "editor", {
      configurable: true,
      get: () => held,
      set: (value: unknown) => {
        held = value;
        Object.defineProperty(window, "editor", { configurable: true, writable: true, value });
        if (looksLikeEditor(value)) {
          gateStorage(value);
          editorReady.resolve(value);
        }
      },
    });
  } catch (error) {
    editorReady.reject(error);
  }
}

capture();

function three(): ThreeLib {
  const T = (window as Window & { THREE?: ThreeLib }).THREE;
  if (!T || !T.ObjectLoader) throw new Error("three.js isn't loaded yet.");
  return T;
}

function entryOf(node: ThreeNode): string {
  const kids = node.children;
  node.children = [];
  try {
    return JSON.stringify(node.toJSON());
  } finally {
    node.children = kids;
  }
}

function placesOf(scene: ThreeNode): Found {
  const places: Record<string, string> = {};
  const nodes: Record<string, ThreeNode> = {};
  places[scene.uuid] = JSON.stringify({ parent: null, index: 0 });
  nodes[scene.uuid] = scene;
  scene.traverse((node) => {
    node.children.forEach((child, index) => {
      places[child.uuid] = JSON.stringify({ parent: node.uuid, index });
      nodes[child.uuid] = child;
    });
  });
  return { places, nodes };
}

function writeScene(target: YDoc, scene: ThreeNode): void {
  const found = placesOf(scene);
  const objects = target.getMap<string>(OBJECTS);
  const places = target.getMap<string>(PLACES);
  Object.keys(found.places).forEach((uuid) => {
    const entry = entryOf(found.nodes[uuid]);
    if (objects.get(uuid) !== entry) objects.set(uuid, entry);
    if (places.get(uuid) !== found.places[uuid]) places.set(uuid, found.places[uuid]);
  });
  const stale: string[] = [];
  places.forEach((_value, uuid) => {
    if (!(uuid in found.places)) stale.push(uuid);
  });
  objects.forEach((_value, uuid) => {
    if (!(uuid in found.places) && stale.indexOf(uuid) < 0) stale.push(uuid);
  });
  stale.forEach((uuid) => {
    places.delete(uuid);
    objects.delete(uuid);
  });
}

function sceneFromJson(json: unknown): SceneNode {
  const record = object(json);
  const data = record.scene && object(record.metadata).type === "App" ? record.scene : record;
  const parsed = new (three().ObjectLoader)().parse(data);
  if (parsed && parsed.isScene) return parsed as SceneNode;
  const scene = new (three().Scene)();
  if (parsed) scene.add(parsed);
  return scene;
}

function assemble(current: YDoc): Record<string, unknown> {
  const objects = current.getMap<string>(OBJECTS);
  const places = current.getMap<string>(PLACES);
  const lists = ["geometries", "materials", "textures", "images", "shapes", "skeletons", "animations", "nodes"];
  const out: Record<string, unknown> = { metadata: { version: 4.6, type: "Object", generator: "Object3D.toJSON" } };
  const collected: Record<string, unknown[]> = {};
  const seen: Record<string, Set<unknown>> = {};
  lists.forEach((key) => {
    collected[key] = [];
    out[key] = collected[key];
    seen[key] = new Set();
  });
  const nodes: Record<string, NodeJson> = {};
  objects.forEach((value, uuid) => {
    const entry = parse(value) as ObjectJson | null;
    if (!entry || !entry.object) return;
    lists.forEach((key) => {
      const items = entry[key];
      (Array.isArray(items) ? items : []).forEach((item: unknown) => {
        const id = item ? (item as { uuid?: unknown }).uuid : undefined;
        if (id && !seen[key].has(id)) {
          seen[key].add(id);
          collected[key].push(item);
        }
      });
    });
    entry.object.children = [];
    nodes[uuid] = entry.object;
  });
  let root = null as string | null;
  const placed: { uuid: string; parent: string; index: number }[] = [];
  places.forEach((value, uuid) => {
    const place = parse(value) as Place | null;
    if (!place || !nodes[uuid]) return;
    if (place.parent === null) root = uuid;
    else placed.push({ uuid, parent: place.parent, index: place.index });
  });
  placed.sort((left, right) => left.index - right.index || (left.uuid < right.uuid ? -1 : 1));
  placed.forEach((place) => {
    if (nodes[place.parent]) nodes[place.parent].children?.push(nodes[place.uuid]);
  });
  Object.keys(nodes).forEach((uuid) => {
    if (!nodes[uuid].children?.length) delete nodes[uuid].children;
  });
  lists.forEach((key) => {
    if (!collected[key].length) delete out[key];
  });
  out.object = root ? nodes[root] : new (three().Scene)().toJSON().object;
  return out;
}

function sceneText(current: Editor): string {
  return JSON.stringify(current.scene.toJSON());
}

let dirty = new Set<ThreeNode>();
let flushQueued = false;

function mark(node: ThreeNode | null | undefined, deep?: boolean): void {
  if (applying) return;
  if (node && node.isObject3D) {
    if (deep) node.traverse((child) => { dirty.add(child); });
    else dirty.add(node);
  }
  if (flushQueued) return;
  flushQueued = true;
  Promise.resolve().then(flush);
}

function flush(): void {
  flushQueued = false;
  const changed = dirty;
  dirty = new Set();
  if (onLocalChange) onLocalChange();
  const current = editor;
  const live = doc;
  if (!bound || !current || !live) return;
  const found = placesOf(current.scene);
  const objects = live.getMap<string>(OBJECTS);
  const places = live.getMap<string>(PLACES);
  live.transact(() => {
    changed.forEach((node) => {
      if (!(node.uuid in found.places)) return;
      const entry = entryOf(node);
      known.set(node.uuid, entry);
      if (objects.get(node.uuid) !== entry) objects.set(node.uuid, entry);
    });
    Object.keys(found.places).forEach((uuid) => {
      if (places.get(uuid) !== found.places[uuid]) places.set(uuid, found.places[uuid]);
      if (!objects.has(uuid)) {
        const entry = entryOf(found.nodes[uuid]);
        known.set(uuid, entry);
        objects.set(uuid, entry);
      }
    });
    const stale: string[] = [];
    places.forEach((_value, uuid) => {
      if (!(uuid in found.places)) stale.push(uuid);
    });
    stale.forEach((uuid) => {
      places.delete(uuid);
      objects.delete(uuid);
      known.delete(uuid);
    });
  }, LOCAL);
}

function watchSignals(current: Editor): void {
  const signals = current.signals as unknown as Partial<Record<string, Partial<Signal<[ThreeNode | undefined]>>>>;
  const on = (name: string, handler: (node?: ThreeNode) => void): void => {
    const signal = signals[name];
    if (signal && typeof signal.add === "function") signal.add(handler);
  };
  on("objectChanged", (node) => { mark(node); });
  on("objectAdded", (node) => { mark(node, true); });
  on("objectRemoved", () => { mark(null); });
  on("geometryChanged", (node) => { mark(node || current.selected); });
  on("materialChanged", (node) => { mark(node || current.selected); });
  on("sceneGraphChanged", () => { mark(null); });
  ["sceneBackgroundChanged", "sceneEnvironmentChanged", "sceneFogChanged", "sceneFogSettingsChanged"].forEach((name) => {
    on(name, () => { mark(current.scene); });
  });
}

function copySceneProps(scene: SceneNode, entry: string): void {
  const parsed = sceneFromJson(parse(entry));
  scene.name = parsed.name;
  scene.background = parsed.background;
  scene.environment = parsed.environment;
  scene.fog = parsed.fog;
  scene.backgroundBlurriness = parsed.backgroundBlurriness;
  scene.backgroundIntensity = parsed.backgroundIntensity;
  scene.userData = parsed.userData;
}

function nodeFromEntry(entry: string): ThreeNode | null {
  const data = parse(entry);
  if (!data) return null;
  const node = new (three().ObjectLoader)().parse(data);
  node.children.slice().forEach((child) => { node.remove(child); });
  return node;
}

function depthOf(uuid: string, wanted: Record<string, Place>): number {
  let depth = 0;
  let at: Place | undefined = wanted[uuid];
  while (at && at.parent !== null && depth < 1000) {
    depth++;
    at = wanted[at.parent];
  }
  return depth;
}

function applyRoom(): void {
  applyQueued = false;
  const current = editor;
  const live = doc;
  if (!bound || !current || !live) return;
  const objects = live.getMap<string>(OBJECTS);
  const placesMap = live.getMap<string>(PLACES);
  const wanted: Record<string, Place> = {};
  let rootId = null as string | null;
  placesMap.forEach((value, uuid) => {
    const place = parse(value) as Place | null;
    if (!place) return;
    wanted[uuid] = place;
    if (place.parent === null) rootId = uuid;
  });
  if (!rootId) return;
  const root = rootId;
  const selected = current.selected ? current.selected.uuid : null;
  const nodes = placesOf(current.scene).nodes;
  const pending: Record<string, ThreeNode> = {};
  applying = true;
  try {
    if (current.scene.uuid !== root) {
      delete nodes[current.scene.uuid];
      current.scene.uuid = root;
      nodes[root] = current.scene;
    }
    objects.forEach((entry, uuid) => {
      if (known.get(uuid) === entry) return;
      known.set(uuid, entry);
      if (uuid === root) {
        copySceneProps(current.scene, entry);
        return;
      }
      const fresh = nodeFromEntry(entry);
      if (!fresh) return;
      const old = nodes[uuid];
      if (!old || !old.parent) {
        pending[uuid] = fresh;
        return;
      }
      const parent = old.parent;
      const index = parent.children.indexOf(old);
      const kids = old.children.slice();
      current.removeObject(old);
      kids.forEach((kid) => {
        old.remove(kid);
        fresh.add(kid);
      });
      current.addObject(fresh, parent, index);
      nodes[uuid] = fresh;
    });
    const order = Object.keys(wanted)
      .filter((uuid) => uuid !== root)
      .sort((left, right) => depthOf(left, wanted) - depthOf(right, wanted));
    const touched = new Set<ThreeNode>();
    order.forEach((uuid) => {
      const place = wanted[uuid];
      const parent = place.parent === null ? undefined : nodes[place.parent];
      const node = nodes[uuid] || pending[uuid];
      if (!parent || !node) return;
      if (pending[uuid]) {
        current.addObject(node, parent, Math.min(place.index, parent.children.length));
        nodes[uuid] = node;
        delete pending[uuid];
      } else if (node.parent !== parent) {
        if (node.parent) node.parent.remove(node);
        parent.children.splice(Math.min(place.index, parent.children.length), 0, node);
        node.parent = parent;
      }
      touched.add(parent);
    });
    touched.forEach((parent) => {
      parent.children.sort((left, right) => {
        const a = wanted[left.uuid];
        const b = wanted[right.uuid];
        return (a ? a.index : Infinity) - (b ? b.index : Infinity);
      });
    });
    Object.keys(nodes).forEach((uuid) => {
      if (uuid === root || wanted[uuid]) return;
      const node = nodes[uuid];
      if (node.parent) current.removeObject(node);
      known.delete(uuid);
    });
    if (selected && nodes[selected] && current.selected && current.selected.uuid === selected && current.selected !== nodes[selected]) {
      current.select(nodes[selected]);
    }
    current.signals.sceneGraphChanged.dispatch();
  } finally {
    applying = false;
  }
}

let applyQueued = false;

function applySoon(): void {
  if (applyQueued) return;
  applyQueued = true;
  Promise.resolve().then(applyRoom);
}

function loadFromFile(current: Editor, data: ArrayBuffer, scratch: YDoc): void {
  const json = parse(new TextDecoder().decode(data));
  const scene = json ? sceneFromJson(json) : current.scene;
  scratch.transact(() => { writeScene(scratch, scene); });
}

function serialize(current: YDoc): string {
  return JSON.stringify(assemble(current));
}

function bind(): void {
  if (bound) return;
  bound = true;
  applyRoom();
}

const marks = new Map<number, PeerMark>();
let redrawQueued = false;

function viewportDom(): HTMLElement | null {
  return document.getElementById("viewport");
}

function dropMark(clientId: number): void {
  const mark = marks.get(clientId);
  if (!mark) return;
  marks.delete(clientId);
  if (mark.box.parent) mark.box.parent.remove(mark.box);
  if (mark.box.geometry) mark.box.geometry.dispose();
  if (mark.tag.parentNode) mark.tag.parentNode.removeChild(mark.tag);
}

function redraw(): void {
  if (redrawQueued) return;
  redrawQueued = true;
  Promise.resolve().then(() => {
    redrawQueued = false;
    if (editor) editor.signals.cameraChanged.dispatch(editor.viewportCamera);
  });
}

function selectedOf(state: unknown): string | null {
  const record = object(state);
  const own = object(record.three);
  const presence = object(record.presence);
  const uuid = own.selected || presence.selected;
  return typeof uuid === "string" ? uuid : null;
}

function paintPeers(): void {
  const live = room;
  const current = editor;
  if (!live || !current) return;
  const T = three();
  const seen = new Set<number>();
  peersOf(live).forEach((peer) => {
    const uuid = selectedOf(peer.state);
    const node = uuid ? current.objectByUuid(uuid) : null;
    if (!node || node === current.scene) return;
    seen.add(peer.clientId);
    let mark = marks.get(peer.clientId);
    if (mark && (mark.node !== node || mark.name !== peer.name)) {
      dropMark(peer.clientId);
      mark = undefined;
    }
    if (!mark) {
      const box = new T.BoxHelper(node, peer.color);
      box.material.depthTest = false;
      box.material.transparent = true;
      current.sceneHelpers.add(box);
      const tag = document.createElement("div");
      tag.textContent = peer.name || "Someone";
      tag.style.cssText =
        "position:absolute;pointer-events:none;padding:0 4px;border-radius:4px;font:11px system-ui,sans-serif;" +
        "white-space:nowrap;color:#3c3836;transform:translate(-50%,-100%);background:" + peer.color;
      const dom = viewportDom();
      if (dom) dom.appendChild(tag);
      mark = { box, tag, node, name: peer.name };
      marks.set(peer.clientId, mark);
    }
  });
  Array.from(marks.keys()).forEach((clientId) => {
    if (!seen.has(clientId)) dropMark(clientId);
  });
  redraw();
}

function placeTags(): void {
  const current = editor;
  if (!marks.size || !current) return;
  const T = three();
  const dom = viewportDom();
  if (!dom) return;
  const width = dom.clientWidth;
  const height = dom.clientHeight;
  marks.forEach((mark) => {
    mark.box.update();
    const bounds = new T.Box3().setFromObject(mark.node);
    if (bounds.isEmpty()) {
      mark.tag.style.display = "none";
      return;
    }
    const top = new T.Vector3((bounds.min.x + bounds.max.x) / 2, bounds.max.y, (bounds.min.z + bounds.max.z) / 2);
    top.project(current.viewportCamera);
    const visible = top.z > -1 && top.z < 1;
    mark.tag.style.display = visible ? "" : "none";
    mark.tag.style.left = Math.round(((top.x + 1) / 2) * width) + "px";
    mark.tag.style.top = Math.round(((1 - top.y) / 2) * height - 4) + "px";
  });
}

function publishSelection(node: ThreeNode | null): void {
  const current = editor;
  if (!room || !current) return;
  room.awareness.setLocalStateField("three", { selected: node && node !== current.scene ? node.uuid : null });
}

function watchPresence(live: FileRoom, current: Editor): void {
  live.awareness.on("change", paintPeers);
  current.signals.objectSelected.add(publishSelection);
  current.signals.sceneRendered.add(placeTags);
  current.signals.sceneGraphChanged.add(() => {
    if (marks.size) paintPeers();
  });
  publishSelection(current.selected);
  paintPeers();
}

function goLive(fileRoom: FileRoom, current: Editor): void {
  room = fileRoom;
  doc = fileRoom.doc;
  const found = placesOf(current.scene);
  Object.keys(found.nodes).forEach((uuid) => {
    if (!known.has(uuid)) known.set(uuid, entryOf(found.nodes[uuid]));
  });
  const observe = (event: { transaction: { origin: unknown } }): void => {
    if (event.transaction.origin === LOCAL) return;
    applySoon();
  };
  doc.getMap<string>(OBJECTS).observe(observe);
  doc.getMap<string>(PLACES).observe(observe);
  bind();
  watchPresence(fileRoom, current);
}

function showScene(current: Editor, scene: SceneNode): void {
  applying = true;
  try {
    current.clear();
    current.setScene(scene);
  } finally {
    applying = false;
  }
}

let opened: OpenedDocument | null = null;

function start(): void {
  const connected = Promise.resolve().then(() => connect({ applyTheme: false }).catch(() => null));
  connected.then((found) => {
    misty = found;
    spaceDecided.resolve(!!found);
  });
  Promise.all([editorReady.promise, connected]).then(([ready]) => {
    editor = ready;
    watchSignals(ready);
    if (!misty) return;
    onLocalChange = () => {
      if (opened && (opened.file || ready.scene.children.length)) opened.changed();
    };
    opened = openDocument(misty, {
      extension: EXTENSION,
      mime: MIME,
      name: "Scene",
      load: (data, scratch) => { loadFromFile(ready, data, scratch); },
      serialize,
      current: () => sceneText(ready),
      show: (data) => {
        const json = parse(new TextDecoder().decode(data));
        if (json) showScene(ready, sceneFromJson(json));
      },
      live: (fileRoom) => { goLive(fileRoom, ready); },
    });
    opened.onFile((file) => {
      fileName = file.name || fileName;
    });
  }).catch(() => {});
}

start();

function needEditor(): Editor {
  if (!editor) throw new Error("The three.js editor is still starting. Try again in a moment.");
  return editor;
}

function vector(value: unknown): value is Vector3Tuple {
  return Array.isArray(value) && value.length === 3 && value.every((part: unknown) => typeof part === "number" && isFinite(part));
}

function text(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function tuple(value: Vector3): Vector3Tuple {
  return [value.x, value.y, value.z];
}

function degrees(radians: number): number {
  return Math.round(((radians * 180) / Math.PI) * 1000) / 1000;
}

function unique(ids: string[]): string[] {
  return Array.from(new Set(ids));
}

const SHAPES: Record<string, (T: ThreeLib) => Geometry> = {
  box: (T) => new T.BoxGeometry(1, 1, 1),
  sphere: (T) => new T.SphereGeometry(0.5, 32, 16),
  cylinder: (T) => new T.CylinderGeometry(0.5, 0.5, 1, 32),
  cone: (T) => new T.ConeGeometry(0.5, 1, 32),
  torus: (T) => new T.TorusGeometry(0.5, 0.2, 16, 48),
  plane: (T) => new T.PlaneGeometry(1, 1),
};
const LIGHTS: Record<string, (T: ThreeLib) => ThreeNode> = {
  point_light: (T) => new T.PointLight(0xffffff, 1),
  directional_light: (T) => new T.DirectionalLight(0xffffff, 1),
  ambient_light: (T) => new T.AmbientLight(0x404040, 1),
  spot_light: (T) => new T.SpotLight(0xffffff, 1),
};
const KINDS = Object.keys(SHAPES).concat(Object.keys(LIGHTS));
const GEOMETRY_KINDS: Record<string, string> = {
  BoxGeometry: "box",
  SphereGeometry: "sphere",
  CylinderGeometry: "cylinder",
  ConeGeometry: "cone",
  TorusGeometry: "torus",
  PlaneGeometry: "plane",
};
const LIGHT_KINDS: Record<string, string> = {
  PointLight: "point_light",
  DirectionalLight: "directional_light",
  AmbientLight: "ambient_light",
  SpotLight: "spot_light",
};

function kindOf(node: ThreeNode): string {
  if (node.type === "Mesh" && node.geometry) return GEOMETRY_KINDS[node.geometry.type] ?? node.type;
  return LIGHT_KINDS[node.type] ?? node.type;
}

function colorOf(node: ThreeNode): string | undefined {
  if (node.material && node.material.color) return "#" + node.material.color.getHexString();
  if (node.isLight && node.color) return "#" + node.color.getHexString();
  return undefined;
}

interface ThreeSceneObject extends SceneObject {
  type: string;
  visible: boolean;
  geometry?: string;
}

interface ThreeSceneRead extends SceneRead {
  objects: ThreeSceneObject[];
  file: string | null;
  live: boolean;
}

interface Placement {
  name?: string;
  position?: Vector3Tuple;
  rotation?: Vector3Tuple;
  scale?: Vector3Tuple;
  color?: string;
  visible?: boolean;
}

interface ThreeAddObject extends Placement {
  id?: string;
  type: string;
  parent?: string;
}

interface ThreeChange extends Placement {
  id: string;
  type?: string;
  parent?: string;
}

interface Made {
  node: ThreeNode;
  parent: ThreeNode;
}

function describe(node: ThreeNode, root: ThreeNode): ThreeSceneObject {
  const out: ThreeSceneObject = {
    id: node.uuid,
    type: kindOf(node),
    position: tuple(node.position),
    rotation: [degrees(node.rotation.x), degrees(node.rotation.y), degrees(node.rotation.z)],
    scale: tuple(node.scale),
    visible: node.visible,
  };
  if (node.name) out.name = node.name;
  if (node.parent && node.parent !== root) out.parent = node.parent.uuid;
  const color = colorOf(node);
  if (color) out.material = { color };
  if (node.geometry) out.geometry = node.geometry.type;
  if (node.children.length) out.children = node.children.map((child) => child.uuid);
  return out;
}

function find(id: unknown): ThreeNode {
  const node = typeof id === "string" ? needEditor().objectByUuid(id) : null;
  if (!node || node === editor?.scene) throw new Error("The scene has no object " + String(id) + ". Read the scene to see its objects.");
  return node;
}

function placementOf(field: Record<string, unknown>): Placement {
  return {
    name: text(field.name),
    position: vector(field.position) ? field.position : undefined,
    rotation: vector(field.rotation) ? field.rotation : undefined,
    scale: vector(field.scale) ? field.scale : undefined,
    color: text(object(field.material).color),
    visible: typeof field.visible === "boolean" ? field.visible : undefined,
  };
}

function addsOf(input: SceneAddInput): ThreeAddObject[] {
  const items: unknown[] = Array.isArray(input.objects) ? input.objects : [];
  if (!items.length) throw new Error("Give scene_add at least one object in objects.");
  return items.map((item) => {
    const field = object(item);
    return { ...placementOf(field), id: text(field.id), type: String(field.type), parent: text(field.parent) };
  });
}

function changesOf(input: SceneChangeInput): ThreeChange[] {
  const items: unknown[] = Array.isArray(input.changes) ? input.changes : [];
  if (!items.length) throw new Error("Give scene_change at least one change in changes.");
  return items.map((item) => {
    const field = object(item);
    return { ...placementOf(field), id: String(field.id), type: text(field.type), parent: text(field.parent) };
  });
}

function idsOf(input: SceneIdsInput): string[] {
  const items: unknown[] = Array.isArray(input.ids) ? input.ids : [];
  const ids = unique(items.map((item) => String(item)));
  if (!ids.length) throw new Error("Give scene_remove at least one id in ids.");
  return ids;
}

function place(node: ThreeNode, input: Placement): void {
  const T = three();
  if (input.position) node.position.fromArray(input.position);
  if (input.rotation) node.rotation.set(input.rotation[0] * T.MathUtils.DEG2RAD, input.rotation[1] * T.MathUtils.DEG2RAD, input.rotation[2] * T.MathUtils.DEG2RAD);
  if (input.scale) node.scale.fromArray(input.scale);
  if (input.name !== undefined) node.name = input.name;
  if (input.visible !== undefined) node.visible = input.visible;
  if (input.color !== undefined) {
    if (node.material && node.material.color) node.material.color.set(input.color);
    else if (node.isLight && node.color) node.color.set(input.color);
  }
}

function make(kind: string): ThreeNode {
  const T = three();
  const shape = SHAPES[kind];
  const light = LIGHTS[kind];
  let node: ThreeNode;
  if (shape) node = new T.Mesh(shape(T), new T.MeshStandardMaterial());
  else if (light) node = light(T);
  else throw new Error("There's no type " + kind + ". Pick one of " + KINDS.join(", ") + ".");
  node.name = kind.replace(/_/g, " ").replace(/^./, (letter) => letter.toUpperCase());
  return node;
}

function build(objects: ThreeAddObject[], current: Editor): Made[] {
  const made = new Map<string, ThreeNode>();
  return objects.map((item) => {
    const node = make(item.type);
    if (item.id !== undefined) {
      if (made.has(item.id) || current.scene.uuid === item.id || current.objectByUuid(item.id)) {
        throw new Error("The scene already has an object " + item.id + ". Give each new object an id of its own, or leave id out.");
      }
      node.uuid = item.id;
    }
    place(node, item);
    const parent = item.parent === undefined ? current.scene : made.get(item.parent) ?? find(item.parent);
    made.set(node.uuid, node);
    return { node, parent };
  });
}

function target(change: ThreeChange): ThreeNode {
  const node = find(change.id);
  if (change.type !== undefined && change.type !== kindOf(node)) {
    throw new Error("scene_change can't turn " + change.id + " from a " + kindOf(node) + " into a " + change.type + ". Remove it with scene_remove and add a new one with scene_add.");
  }
  if (change.parent !== undefined && change.parent !== node.parent?.uuid) {
    throw new Error("scene_change can't move " + change.id + " into another object. Remove it with scene_remove and add it again under its new parent with scene_add.");
  }
  return node;
}

function removals(ids: string[]): ThreeNode[] {
  const nodes = ids.map(find);
  const gone = new Set(nodes);
  return nodes.filter((node) => {
    for (let at = node.parent; at; at = at.parent) if (gone.has(at)) return false;
    return true;
  });
}

function agentIn(context: unknown): AgentInRoom | null {
  if (!bound || !room) return null;
  const agent = agentOfCall(context);
  if (!agent) return null;
  return joinAsAgent(room, agent, {
    scope: (mirror) => [mirror.getMap(OBJECTS), mirror.getMap(PLACES)],
  });
}

function snapshot(node: ThreeNode): Snapshot {
  return {
    position: node.position.clone(),
    rotation: node.rotation.clone(),
    scale: node.scale.clone(),
    name: node.name,
    visible: node.visible,
    color: node.material && node.material.color ? node.material.color.clone() : node.isLight && node.color ? node.color.clone() : null,
  };
}

function restore(node: ThreeNode, before: Snapshot): void {
  node.position.copy(before.position);
  node.rotation.copy(before.rotation);
  node.scale.copy(before.scale);
  node.name = before.name;
  node.visible = before.visible;
  if (before.color && node.material && node.material.color) node.material.color.copy(before.color);
  else if (before.color && node.isLight && node.color) node.color.copy(before.color);
}

function withProperties(base: unknown, extra: Record<string, JsonSchema>, required: string[] = []): JsonSchema {
  const given = object(base);
  const out: JsonSchema = { ...given, properties: { ...object(given.properties), ...extra } };
  if (required.length) {
    const before: unknown[] = Array.isArray(given.required) ? given.required : [];
    out.required = before.concat(required);
  }
  return out;
}

function propertyOf(base: unknown, field: string): Record<string, unknown> {
  return object(object(object(base).properties)[field]);
}

const VISIBLE: JsonSchema = { type: "boolean", description: "Whether it shows." };

const READ_OBJECTS = propertyOf(SCENE_SPECS.read.outputSchema, "objects");
const READ_OUTPUT = withProperties(
  SCENE_SPECS.read.outputSchema,
  {
    objects: {
      ...READ_OBJECTS,
      items: withProperties(
        READ_OBJECTS.items,
        {
          visible: VISIBLE,
          geometry: { type: "string", description: "A mesh's three.js geometry type, such as BoxGeometry." },
        },
        ["visible"],
      ),
    },
    file: { type: ["string", "null"], description: "The Space file's name." },
    live: { type: "boolean", description: "Whether everyone with the scene open edits it live." },
  },
  ["file", "live"],
);

const ADD_OBJECTS = propertyOf(SCENE_SPECS.add.inputSchema, "objects");
const ADD_INPUT = withProperties(SCENE_SPECS.add.inputSchema, {
  objects: {
    ...ADD_OBJECTS,
    items: withProperties(ADD_OBJECTS.items, {
      id: { type: "string", description: "Its uuid, so later objects in the same call can sit in it; a new one when left out." },
      type: { type: "string", enum: KINDS, description: "The shape or light to add." },
      parent: { type: "string", description: "The id of the object to put it in, or of one added earlier in the same call; the scene when left out." },
      visible: VISIBLE,
    }),
  },
});

const CHANGE_OBJECTS = propertyOf(SCENE_SPECS.change.inputSchema, "changes");
const CHANGE_INPUT = withProperties(SCENE_SPECS.change.inputSchema, {
  changes: {
    ...CHANGE_OBJECTS,
    items: withProperties(CHANGE_OBJECTS.items, {
      id: { type: "string", description: "The object's id, from scene_read." },
      parent: { type: "string", description: "Only its current parent: an object can't be moved into another." },
      visible: VISIBLE,
    }),
  },
});

const read: Verb<Record<string, never>, ThreeSceneRead> = {
  description:
    "Read the open 3D scene: every object in it, flat, leaving out the scene itself. Each has its id (its three.js uuid), its type (box, sphere, cylinder, cone, torus, plane, point_light, directional_light, ambient_light or spot_light for what scene_add makes, else three.js's own type, such as Group or PerspectiveCamera), name, parent (left out for an object straight in the scene), position, rotation in degrees, scale, material color (a light's color too), its children's ids, whether it is visible and a mesh's geometry. Also what the person has selected, the Space file's name and whether everyone with the scene open edits it live. Read it before changing it.",
  outputSchema: READ_OUTPUT,
  execute: () => {
    const current = needEditor();
    const root = current.scene;
    const objects: ThreeSceneObject[] = [];
    root.traverse((node) => {
      if (node !== root) objects.push(describe(node, root));
    });
    const out: ThreeSceneRead = { objects, file: fileName || null, live: bound };
    if (current.selected && current.selected !== root) out.selection = [current.selected.uuid];
    return out;
  },
};

const add: Verb<SceneAddInput, { ids: string[] }> = {
  description:
    "Add shapes (box, sphere, cylinder, cone, torus, plane), each with a standard material, or lights (point_light, directional_light, ambient_light, spot_light) to the scene, all as one change you can undo. Each may have a name, a parent, a position, a rotation in degrees, a scale, a material color such as #ff8800 and whether it is visible. An id you give becomes its uuid, so later objects in the same call can name it as their parent.",
  inputSchema: ADD_INPUT,
  execute: (input, options) => {
    const current = needEditor();
    const built = build(addsOf(input), current);
    const ids = built.map((made) => made.node.uuid);
    const agent = agentIn(options);
    if (agent) {
      const counts = new Map<ThreeNode, number>();
      const entries = built.map(({ node, parent }) => {
        const index = counts.get(parent) ?? parent.children.length;
        counts.set(parent, index + 1);
        return { uuid: node.uuid, entry: entryOf(node), spot: JSON.stringify({ parent: parent.uuid, index }) };
      });
      agent.transact((mirror) => {
        const objects = mirror.getMap(OBJECTS);
        const places = mirror.getMap(PLACES);
        entries.forEach((made) => {
          objects.set(made.uuid, made.entry);
          places.set(made.uuid, made.spot);
        });
      });
      agent.setPresence({ selected: ids[ids.length - 1] });
      return { ids };
    }
    built.forEach(({ node, parent }) => { current.addObject(node, parent, parent.children.length); });
    const last = built[built.length - 1];
    if (last) current.select(last.node);
    return { ids };
  },
};

const change: Verb<SceneChangeInput, { changed: string[] }> = {
  description:
    "Change objects by id, all as one change you can undo: their name, position, rotation in degrees, scale, material color such as #ff8800, or whether they are visible. Only the fields given change. An object can't be moved into another or turned into another type: remove it and add it again.",
  inputSchema: CHANGE_INPUT,
  execute: (input, options) => {
    const current = needEditor();
    const changes = changesOf(input);
    const targets = changes.map((one) => ({ change: one, node: target(one) }));
    const changed = unique(targets.map(({ node }) => node.uuid));
    const agent = agentIn(options);
    if (agent) {
      const before = new Map<ThreeNode, Snapshot>();
      let entries: { uuid: string; entry: string }[] = [];
      try {
        targets.forEach(({ change: one, node }) => {
          if (!before.has(node)) before.set(node, snapshot(node));
          place(node, one);
        });
        entries = Array.from(before.keys()).map((node) => ({ uuid: node.uuid, entry: entryOf(node) }));
      } finally {
        before.forEach((snap, node) => { restore(node, snap); });
      }
      agent.transact((mirror) => {
        const objects = mirror.getMap(OBJECTS);
        entries.forEach((made) => { objects.set(made.uuid, made.entry); });
      });
      agent.setPresence({ selected: changed[changed.length - 1] });
      return { changed };
    }
    targets.forEach(({ change: one, node }) => {
      place(node, one);
      current.signals.objectChanged.dispatch(node);
      if (one.color !== undefined && node.material) current.signals.materialChanged.dispatch(node, 0);
    });
    return { changed };
  },
};

const remove: Verb<SceneIdsInput, { removed: string[] }> = {
  description: "Remove objects by id, with everything in them, all as one change you can undo.",
  execute: (input, options) => {
    const current = needEditor();
    const removed = idsOf(input);
    const nodes = removals(removed);
    const agent = agentIn(options);
    if (agent) {
      const uuids: string[] = [];
      nodes.forEach((node) => { node.traverse((child) => { uuids.push(child.uuid); }); });
      agent.transact((mirror) => {
        const objects = mirror.getMap(OBJECTS);
        const places = mirror.getMap(PLACES);
        uuids.forEach((uuid) => {
          objects.delete(uuid);
          places.delete(uuid);
        });
      });
      agent.setPresence(null);
      return { removed };
    }
    nodes.forEach((node) => { current.removeObject(node); });
    return { removed };
  },
};

const undo: Verb<Record<string, never>, Undone> = (_input, options) => {
  needEditor();
  const agent = agentIn(options);
  if (!agent) throw new Error("Only a live scene keeps each agent's own changes to undo. Put it back with scene_change, scene_add or scene_remove instead.");
  return { undone: agent.undo() };
};

const verbs: SceneTools = { read, add, change, remove, undo };

provideScene(verbs).catch(() => {});
