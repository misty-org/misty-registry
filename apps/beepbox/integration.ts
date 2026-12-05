import { connect, openDocument } from "@misty/sdk";
import type { Misty, OpenedDocument, PageTool } from "@misty/sdk";
import { beepboxTimeline, provideTimeline } from "@misty/sdk/timeline";
import type { BeepBoxSongJson, BeepBoxTimeline } from "@misty/sdk/timeline";

interface BeepBoxSong {
  fromJsonObject(json: Record<string, unknown>): void;
  toJsonObject(): BeepBoxSongJson & Record<string, unknown>;
  toBase64String(): string;
}

interface BeepBoxDoc {
  song: BeepBoxSong;
  notifier: { watch(listener: () => void): void };
  synth?: { playing?: boolean } | null;
  performance: { play(): void; pause(): void };
}

interface BeepBoxEditor {
  doc?: BeepBoxDoc | null;
}

interface BeepBoxWindow {
  beepbox: { Song: new () => BeepBoxSong };
}

interface SongRead extends BeepBoxTimeline {
  file: string | null;
  playing: boolean;
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: Error): void;
}

declare const editor: BeepBoxEditor | undefined;

const EXTENSION = ".beepbox";
const MIME = "application/json";
const SAVE_AFTER_MS = 1000;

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

function parse(text: unknown): unknown {
  if (typeof text !== "string") return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const editorReady = deferred<BeepBoxDoc>();
let song: BeepBoxDoc | null = null;
let lastHash = "";
let onLocalChange: (() => void) | null = null;
let fileName = "";

document.addEventListener(
  "load",
  (event) => {
    const target = event.target as { tagName?: string; src?: string } | null;
    if (!target || target.tagName !== "SCRIPT" || !/beepbox_editor(\.min)?\.js$/.test(target.src || "")) return;
    const settle = () => {
      const found = typeof editor !== "undefined" ? editor : null;
      if (found && found.doc) editorReady.resolve(found.doc);
      else editorReady.reject(new Error("BeepBox didn't start."));
    };
    if (document.readyState !== "loading") settle();
    else document.addEventListener("DOMContentLoaded", settle, { once: true });
  },
  true,
);

function normalized(json: unknown): BeepBoxSong {
  const next = new (window as unknown as BeepBoxWindow).beepbox.Song();
  next.fromJsonObject(record(json));
  return next;
}

function currentJson(doc: BeepBoxDoc): BeepBoxSongJson & Record<string, unknown> {
  return doc.song.toJsonObject();
}

function songText(doc: BeepBoxDoc): string {
  return JSON.stringify(currentJson(doc), null, 2);
}

function show(hash: string): void {
  lastHash = hash;
  window.location.hash = hash;
}

function showJson(json: unknown): void {
  const next = normalized(json);
  const hash = next.toBase64String();
  if (hash !== lastHash) show(hash);
}

function onSongChange(doc: BeepBoxDoc): void {
  let hash: string;
  try {
    hash = doc.song.toBase64String();
  } catch {
    return;
  }
  if (hash === lastHash) return;
  lastHash = hash;
  if (onLocalChange) onLocalChange();
}

function start(): void {
  const connected: Promise<Misty | null> = Promise.resolve().then(() =>
    connect({ applyTheme: false }).catch(() => null),
  );
  Promise.all([editorReady.promise, connected])
    .then(([doc, misty]) => {
      song = doc;
      try {
        lastHash = doc.song.toBase64String();
      } catch {
        lastHash = "";
      }
      doc.notifier.watch(() => onSongChange(doc));
      if (!misty) return;
      const text = () => songText(doc);
      const opened: OpenedDocument = openDocument(misty, {
        extension: EXTENSION,
        mime: MIME,
        name: "Song",
        liveRooms: false,
        saveAfterMs: SAVE_AFTER_MS,
        load: () => {},
        serialize: text,
        current: text,
        show: (data) => {
          const json = parse(new TextDecoder().decode(data));
          if (json) showJson(json);
        },
        live: () => {},
      });
      opened.onFile((file) => {
        fileName = file.name || fileName;
      });
      onLocalChange = () => {
        opened.changed();
      };
    })
    .catch(() => {});
}

start();

function needSong(): BeepBoxDoc {
  if (!song) throw new Error("BeepBox is still starting. Try again in a moment.");
  return song;
}

function summary(doc: BeepBoxDoc): SongRead {
  return {
    file: fileName || null,
    playing: !!(doc.synth && doc.synth.playing),
    ...beepboxTimeline(currentJson(doc)),
  };
}

const NO_INPUT = { type: "object", properties: {}, additionalProperties: false };

const PLAYS = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const own: PageTool<never>[] = [
  {
    name: "play",
    description: "Play the song from where the playhead is.",
    inputSchema: NO_INPUT,
    outputSchema: {
      type: "object",
      properties: { playing: { type: "boolean", description: "True: the song is playing." } },
      required: ["playing"],
      additionalProperties: false,
    },
    annotations: PLAYS,
    phrase: "Played the song",
    execute: () => {
      needSong().performance.play();
      return { playing: true };
    },
  },
  {
    name: "pause",
    description: "Pause the song.",
    inputSchema: NO_INPUT,
    outputSchema: {
      type: "object",
      properties: { playing: { type: "boolean", description: "False: the song is paused." } },
      required: ["playing"],
      additionalProperties: false,
    },
    annotations: PLAYS,
    phrase: "Paused the song",
    execute: () => {
      needSong().performance.pause();
      return { playing: false };
    },
  },
];

provideTimeline(
  {
    read: {
      description:
        "Read the open BeepBox song as a timeline in bars: each channel is a track (its kind, instruments and how many patterns it has) and each bar that plays a pattern is a clip, with the song's tempo (beats_per_minute), key, scale and beats per bar, which file it is in and whether it is playing. Pass full for the whole song as BeepBox's own JSON in timeline as well, the JSON timeline_write takes.",
      phrase: "Read the song",
      execute: (input): SongRead => {
        const given = record(input);
        const doc = needSong();
        return given.full ? { ...summary(doc), timeline: currentJson(doc) } : summary(doc);
      },
    },
    write: {
      description: "Replace the open song with BeepBox JSON in timeline, as timeline_read with full gives it. It is saved in the Space's file.",
      phrase: "Wrote the song",
      execute: (input): { ok: boolean } => {
        const given = record(input);
        needSong();
        const json = record(given.timeline);
        if (!Array.isArray(json.channels))
          throw new Error(
            "The song has no channels. Read it with timeline_read and full, change its timeline JSON and pass it back whole.",
          );
        const next = normalized(json);
        window.location.hash = next.toBase64String();
        return { ok: true };
      },
    },
  },
  own,
).catch(() => {});
