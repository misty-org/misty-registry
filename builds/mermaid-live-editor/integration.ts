import { agentOfCall, connect, joinAsAgent, openDocument } from "@misty/sdk";
import type { AgentInRoom, FileRoom, JsonSchema, Misty, OpenedDocument, PageToolOptions } from "@misty/sdk";
import { bindMonacoModel, provideText, TEXT_SPECS } from "@misty/sdk/text";
import type {
  MonacoCodeEditor,
  MonacoNamespace,
  MonacoTextModel,
  TextRead,
  TextReplaceInput,
  TextSelection,
  TextTools,
  TextWriteInput,
} from "@misty/sdk/text";
import * as Y from "yjs";

interface MonacoHost {
  editor: MonacoCodeEditor;
  mermaidModel: MonacoTextModel;
  monaco: MonacoNamespace;
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

const TEXT = "text";
const EXTENSION = ".mmd";
const MIME = "text/vnd.mermaid";

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  promise.catch(() => {});
  return { promise, resolve, reject };
}

function textOf(data: ArrayBuffer): string {
  return new TextDecoder().decode(data).replace(/\r\n?/g, "\n");
}

const editorReady = deferred<MonacoHost>();
let opened: OpenedDocument | null = null;
let room: FileRoom | null = null;
let monacoHost: MonacoHost | null = null;
let showing = false;

function found(): void {
  const published = (window as Window & { mistyMonaco?: MonacoHost | null }).mistyMonaco;
  if (published && published.editor && published.mermaidModel) editorReady.resolve(published);
}

window.addEventListener("misty-monaco", found);
found();

function setModel(model: MonacoTextModel, value: string): void {
  if (model.getValue() === value) return;
  showing = true;
  try {
    model.pushEditOperations([], [{ range: model.getFullModelRange(), text: value }], () => null);
  } finally {
    showing = false;
  }
}

function connectToMisty(): Promise<Misty | null> {
  return connect({ applyTheme: false }).catch(() => null);
}

Promise.all([editorReady.promise, connectToMisty()])
  .then(([published, misty]) => {
    const { editor, mermaidModel: model, monaco } = published;
    monacoHost = published;
    model.setEOL(0);
    if (!misty) return;
    model.onDidChangeContent(() => {
      if (!showing && opened) opened.changed();
    });
    opened = openDocument(misty, {
      extension: EXTENSION,
      mime: MIME,
      name: "Diagram",
      load: (data, doc) => {
        doc.getText(TEXT).insert(0, textOf(data));
      },
      serialize: (doc) => doc.getText(TEXT).toString(),
      current: () => model.getValue(),
      show: (data) => {
        setModel(model, textOf(data));
      },
      live: (fileRoom) => {
        room = fileRoom;
        bindMonacoModel(fileRoom, { editor, model, monaco }, { text: fileRoom.doc.getText(TEXT) });
      },
    });
  })
  .catch(() => {});

function needEditor(): MonacoHost {
  if (!monacoHost) throw new Error("The Mermaid editor is still starting. Try again in a moment.");
  return monacoHost;
}

function agentIn(context: PageToolOptions): AgentInRoom | null {
  if (!room) return null;
  const agent = agentOfCall(context);
  if (!agent) return null;
  return joinAsAgent(room, agent, {
    scope: (mirror) => mirror.getText(TEXT),
  });
}

function markAt(agent: AgentInRoom, text: Y.Text, from: number, to: number): void {
  agent.setPresence({
    selection: {
      anchor: Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text, from)),
      head: Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text, to)),
    },
  });
}

function findOnce(value: string, piece: string): number {
  const at = value.indexOf(piece);
  if (at < 0) throw new Error("The diagram's text doesn't contain that. Read the diagram and copy the piece exactly.");
  if (value.indexOf(piece, at + 1) >= 0) throw new Error("That text appears more than once. Give a longer piece.");
  return at;
}

interface MermaidRead extends TextRead {
  file: string | null;
  live: boolean;
}

function propertiesOf(schema: JsonSchema): JsonSchema {
  const properties = schema.properties;
  return properties && typeof properties === "object" && !Array.isArray(properties) ? { ...properties } : {};
}

function selectionOf(editor: MonacoCodeEditor, model: MonacoTextModel): TextSelection | null {
  if (editor.getModel() !== model) return null;
  const picked = editor.getSelection();
  if (!picked) return null;
  const from = model.getOffsetAt(picked.getStartPosition());
  const to = model.getOffsetAt(picked.getEndPosition());
  return from === to ? null : { from, to };
}

function readDiagram(): MermaidRead {
  const { editor, mermaidModel: current } = needEditor();
  return {
    text: current.getValue(),
    format: "plain",
    selection: selectionOf(editor, current),
    file: opened && opened.file ? opened.file.name : null,
    live: !!room,
  };
}

function writeDiagram(input: TextWriteInput, options: PageToolOptions): { length: number } {
  const { mermaidModel: current } = needEditor();
  const given = input.text;
  if (typeof given !== "string") throw new Error("Give the whole diagram in Mermaid syntax as text.");
  const source = given.replace(/\r\n?/g, "\n");
  const agent = agentIn(options);
  if (agent) {
    agent.transact((mirror) => {
      const text = mirror.getText(TEXT);
      text.delete(0, text.length);
      text.insert(0, source);
    });
    markAt(agent, agent.doc.getText(TEXT), 0, source.length);
    return { length: source.length };
  }
  current.pushEditOperations([], [{ range: current.getFullModelRange(), text: source }], () => null);
  return { length: current.getValue().length };
}

function replaceInDiagram(input: TextReplaceInput, options: PageToolOptions): { replaced: number } {
  const { mermaidModel: current, monaco } = needEditor();
  const find = input.find;
  const given = input.replace;
  if (typeof find !== "string" || !find || typeof given !== "string") {
    throw new Error("Give the text to find, as it appears in text_read's text, and what replaces it.");
  }
  const replacement = given.replace(/\r\n?/g, "\n");
  const agent = agentIn(options);
  if (agent) {
    const mirrored = agent.doc.getText(TEXT);
    const spot = findOnce(mirrored.toString(), find);
    agent.transact((mirror) => {
      const text = mirror.getText(TEXT);
      text.delete(spot, find.length);
      text.insert(spot, replacement);
    });
    markAt(agent, mirrored, spot, spot + replacement.length);
    return { replaced: 1 };
  }
  const at = findOnce(current.getValue(), find);
  const start = current.getPositionAt(at);
  const end = current.getPositionAt(at + find.length);
  current.pushEditOperations(
    [],
    [{ range: new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column), text: replacement }],
    () => null,
  );
  return { replaced: 1 };
}

function undoMine(_input: Record<string, never>, options: PageToolOptions): { undone: boolean } {
  needEditor();
  const agent = agentIn(options);
  if (!agent) {
    throw new Error("Only a live diagram keeps each agent's own changes to undo. Put the text back with text_replace instead.");
  }
  return { undone: agent.undo() };
}

const tools: TextTools = {
  read: {
    description:
      "Read the open Mermaid diagram's source as text and which Space file it is, with where the person's selection is. Everyone with the file open edits the same text live.",
    outputSchema: {
      ...TEXT_SPECS.read.outputSchema,
      properties: {
        ...propertiesOf(TEXT_SPECS.read.outputSchema),
        file: { type: ["string", "null"], description: "The Space file's name." },
        live: { type: "boolean", description: "Whether everyone with the file open edits it live." },
      },
      required: ["text", "file", "live"],
    },
    phrase: "Read the diagram",
    execute: readDiagram,
  },
  write: {
    description:
      "Replace the open diagram's whole Mermaid source with new text. The preview redraws, and everyone with the file open sees it as your change. For a small change use text_replace instead.",
    phrase: "Wrote the diagram",
    execute: writeDiagram,
  },
  replace: {
    description:
      "Replace one exact piece of the diagram's source with another, leaving the rest as it is, so edits others make at the same time are kept. find must appear exactly once.",
    phrase: "Edited the diagram",
    execute: replaceInDiagram,
  },
  undo: {
    description: "Take back your own last change to the diagram, leaving everyone else's as they are.",
    phrase: "Undid its last change",
    execute: undoMine,
  },
};

provideText(tools).catch(() => {});
