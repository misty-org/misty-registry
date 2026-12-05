import { connect, openDocument } from "@misty/sdk";
import type { FileRef, Misty, OpenedDocument, Room } from "@misty/sdk";
import { pdfFind, pdfPageNumber, pdfText, providePages } from "@misty/sdk/pages";
import type { PagesRead, PdfDocumentLike } from "@misty/sdk/pages";

interface AnnotationStorage {
  modified?: boolean;
  mistyWatched?: boolean;
  onSetModified?: ((...args: unknown[]) => void) | null;
  resetModified?(): void;
}

interface PdfDocument extends PdfDocumentLike {
  annotationStorage: AnnotationStorage | null;
  getMetadata(): Promise<unknown>;
  saveDocument(): Promise<Uint8Array>;
}

interface PdfViewer {
  initializedPromise?: Promise<void>;
  pdfDocument: PdfDocument | null;
  page: number;
  pagesCount: number;
  open(source: { data: Uint8Array }): Promise<void>;
  eventBus: { on(name: string, listener: () => void): void };
}

interface PdfViewerOptions {
  set?(name: string, value: unknown): void;
}

interface PdfJsWindow {
  PDFViewerApplication?: PdfViewer;
  PDFViewerApplicationOptions?: PdfViewerOptions;
}

interface PersonOnPage {
  name: string;
  page: number | null;
}

interface PdfRead extends PagesRead {
  file: string | null;
  title: string | null;
  page: number;
  unsaved: boolean;
  people: PersonOnPage[];
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: Error): void;
}

const MIME = "application/pdf";
const SAVE_AFTER_MS = 1500;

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

const pdfjs = window as unknown as PdfJsWindow;

function quiet(): void {
  const options = pdfjs.PDFViewerApplicationOptions;
  if (!options || typeof options.set !== "function") return;
  options.set("defaultUrl", "");
  options.set("disableHistory", true);
}

document.addEventListener("webviewerloaded", quiet);

const viewerReady = deferred<PdfViewer>();
let viewer: PdfViewer | null = null;
let room: Room | null = null;
let file: FileRef | null = null;
let opening: Promise<void> = Promise.resolve();
let opened: OpenedDocument | null = null;

window.addEventListener("load", () => {
  const found = pdfjs.PDFViewerApplication;
  if (!found || !found.initializedPromise) {
    viewerReady.reject(new Error("PDF.js didn't start."));
    return;
  }
  void found.initializedPromise.then(() => {
    viewerReady.resolve(found);
  });
});

function storage(): AnnotationStorage | null {
  const pdf = viewer && viewer.pdfDocument;
  return pdf ? pdf.annotationStorage : null;
}

function modified(): boolean {
  const store = storage();
  return !!(store && store.modified);
}

function watchEdits(): void {
  const store = storage();
  if (!store || store.mistyWatched) return;
  store.mistyWatched = true;
  const original = store.onSetModified;
  store.onSetModified = function (this: unknown, ...args: unknown[]) {
    if (typeof original === "function") original.apply(this, args);
    if (opened) opened.changed();
  };
}

function show(app: PdfViewer, data: ArrayBuffer, page: number): Promise<void> {
  opening = opening.then(() =>
    app.open({ data: new Uint8Array(data) }).then(() => {
      watchEdits();
      if (page && app.pagesCount >= page) app.page = page;
    }),
  );
  return opening;
}

function joinRoom(misty: Misty, app: PdfViewer, fileId: string): void {
  let joined: Room;
  try {
    joined = misty.room("file:" + fileId);
  } catch {
    room = null;
    return;
  }
  room = joined;
  const publish = () => {
    if (room && room.awareness) room.awareness.setLocalStateField("pdf", { page: app.page });
  };
  app.eventBus.on("pagechanging", publish);
  Promise.resolve((joined as Room & { ready?: Promise<void> }).ready || joined.synced)
    .then(publish)
    .catch(() => {});
}

function people(): PersonOnPage[] {
  const current = room;
  if (!current || !current.awareness) return [];
  const mine = current.awareness.clientID;
  const found: PersonOnPage[] = [];
  current.awareness.getStates().forEach((state, clientId) => {
    if (clientId === mine) return;
    const who = current.identity ? current.identity(clientId) : null;
    const pdf = record(record(state).pdf);
    found.push({ name: who ? who.name : "Someone", page: typeof pdf.page === "number" ? pdf.page : null });
  });
  return found;
}

function start(): void {
  const connected: Promise<Misty | null> = Promise.resolve().then(() =>
    connect({ applyTheme: false }).catch(() => null),
  );
  Promise.all([viewerReady.promise, connected])
    .then(([app, misty]) => {
      viewer = app;
      app.eventBus.on("documentloaded", watchEdits);
      if (!misty) return;
      const permissions: readonly string[] = Array.isArray(misty.permissions) ? misty.permissions : [];
      let joined = false;
      const shared = openDocument(misty, {
        extension: ".pdf",
        mime: MIME,
        name: "Document",
        liveRooms: false,
        saveAfterMs: SAVE_AFTER_MS,
        load: () => {},
        serialize: () => new Uint8Array(0),
        current: () => {
          const pdf = app.pdfDocument;
          if (!pdf) throw new Error("No PDF is open.");
          return pdf.saveDocument();
        },
        show: (data, shown) => {
          document.title = shown.name;
          return show(app, data, app.page);
        },
        live: () => {},
      });
      opened = shared;
      shared.onFile((shown) => {
        file = shown;
        const store = storage();
        if (store && typeof store.resetModified === "function") store.resetModified();
        if (!joined && permissions.includes("rooms")) {
          joined = true;
          joinRoom(misty, app, shown.id);
        }
      });
    })
    .catch(() => {});
}

start();

function needDocument(): { app: PdfViewer; pdf: PdfDocument } {
  if (!viewer || !viewer.pdfDocument) throw new Error("No PDF is open yet. Open one from the Space's files.");
  return { app: viewer, pdf: viewer.pdfDocument };
}

providePages({
  read: {
    description:
      "Read what PDF is open: its file name, title, number of pages, the page in view, whether it has markup not yet saved, and which page each other person with it open is on.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    outputSchema: {
      type: "object",
      properties: {
        file: { type: ["string", "null"], description: "The Space file's name." },
        title: { type: ["string", "null"], description: "The PDF's own title." },
        pages: { type: "number" },
        page: { type: "number", description: "The page in view." },
        unsaved: { type: "boolean", description: "Whether it has markup not yet saved." },
        people: {
          type: "array",
          items: {
            type: "object",
            properties: { name: { type: "string" }, page: { type: ["number", "null"] } },
            required: ["name", "page"],
          },
        },
      },
      required: ["file", "title", "pages", "page", "unsaved", "people"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    phrase: "Read the PDF's details",
    execute: (): Promise<PdfRead> => {
      const { app, pdf } = needDocument();
      return pdf
        .getMetadata()
        .catch(() => ({}))
        .then((meta): PdfRead => {
          const info = record(record(meta).info);
          return {
            file: file ? file.name : null,
            title: (info.Title as string | undefined) || null,
            pages: pdf.numPages,
            page: app.page,
            unsaved: modified(),
            people: people(),
          };
        });
    },
  },
  text: {
    description: "Read the text of pages of the open PDF, from page to through (at most 20 pages at once).",
    inputSchema: {
      type: "object",
      properties: {
        page: { type: "number", description: "The first page, from 1." },
        through: { type: "number", description: "The last page; the first one when left out." },
      },
      required: ["page"],
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: {
        pages: {
          type: "array",
          items: {
            type: "object",
            properties: { page: { type: "number" }, text: { type: "string" } },
            required: ["page", "text"],
          },
        },
      },
      required: ["pages"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    phrase: "Read page {page}",
    execute: (input) => {
      const given = record(input);
      return pdfText(needDocument().pdf, given.page, given.through);
    },
  },
  find: {
    description: "Find text in the open PDF: the pages it is on, each with the line around it.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string", description: "The text to find; case doesn't matter." } },
      required: ["text"],
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: {
        matches: {
          type: "array",
          description: "At most 50 matches, in page order.",
          items: {
            type: "object",
            properties: { page: { type: "number" }, line: { type: "string" } },
            required: ["page", "line"],
          },
        },
      },
      required: ["matches"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    phrase: "Looked for {text}",
    execute: (input) => {
      const given = record(input);
      return pdfFind(needDocument().pdf, given.text);
    },
  },
  go: {
    description: "Show a page of the open PDF.",
    inputSchema: {
      type: "object",
      properties: { page: { type: "number", description: "The page to show, from 1." } },
      required: ["page"],
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: { page: { type: "number", description: "The page now in view." } },
      required: ["page"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    phrase: "Went to page {page}",
    execute: (input) => {
      const given = record(input);
      const { app, pdf } = needDocument();
      app.page = pdfPageNumber(pdf, given.page);
      return { page: app.page };
    },
  },
}).catch(() => {});
