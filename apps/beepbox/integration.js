import { connect, openDocument } from "@misty/sdk";
import { beepboxTimeline, provideTimeline } from "@misty/sdk/timeline";

var MistySDK = { connect: connect, openDocument: openDocument };

(function () {
  "use strict";

  var EXTENSION = ".beepbox";
  var MIME = "application/json";
  var SAVE_AFTER_MS = 1000;

  function deferred() {
    var parts = {};
    parts.promise = new Promise(function (resolve, reject) {
      parts.resolve = resolve;
      parts.reject = reject;
    });
    parts.promise.catch(function () {});
    return parts;
  }

  function object(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }

  function parse(text) {
    if (typeof text !== "string") return null;
    try {
      return JSON.parse(text);
    } catch (error) {
      return null;
    }
  }

  var editorReady = deferred();
  var song = null;
  var misty = null;
  var lastHash = "";
  var onLocalChange = null;
  var fileName = "";

  document.addEventListener(
    "load",
    function (event) {
      var target = event.target;
      if (!target || target.tagName !== "SCRIPT" || !/beepbox_editor(\.min)?\.js$/.test(target.src || "")) return;
      var settle = function () {
        var found = typeof editor !== "undefined" ? editor : null;
        if (found && found.doc) editorReady.resolve(found.doc);
        else editorReady.reject(new Error("BeepBox didn't start."));
      };
      if (document.readyState !== "loading") settle();
      else document.addEventListener("DOMContentLoaded", settle, { once: true });
    },
    true,
  );

  function normalized(json) {
    var next = new window.beepbox.Song();
    next.fromJsonObject(object(json));
    return next;
  }

  function currentJson() {
    return song.song.toJsonObject();
  }

  function songText() {
    return JSON.stringify(currentJson(), null, 2);
  }

  function show(hash) {
    lastHash = hash;
    window.location.hash = hash;
  }

  function showJson(json) {
    var next = normalized(json);
    var hash = next.toBase64String();
    if (hash !== lastHash) show(hash);
  }

  function onSongChange() {
    var hash;
    try {
      hash = song.song.toBase64String();
    } catch (error) {
      return;
    }
    if (hash === lastHash) return;
    lastHash = hash;
    if (onLocalChange) onLocalChange();
  }

  var opened = null;

  function sdk() {
    return Promise.resolve(MistySDK);
  }

  function start() {
    var module = null;
    var connected = sdk().then(function (found) {
      module = found;
      if (!found) return null;
      return found.connect({ applyTheme: false }).catch(function () { return null; });
    });
    Promise.all([editorReady.promise, connected]).then(function (results) {
      song = results[0];
      misty = results[1];
      try {
        lastHash = song.song.toBase64String();
      } catch (error) {
        lastHash = "";
      }
      song.notifier.watch(onSongChange);
      if (!misty) return;
      opened = module.openDocument(misty, {
        extension: EXTENSION,
        mime: MIME,
        name: "Song",
        liveRooms: false,
        saveAfterMs: SAVE_AFTER_MS,
        load: function () {},
        serialize: songText,
        current: songText,
        show: function (data) {
          var json = parse(new TextDecoder().decode(data));
          if (json) showJson(json);
        },
        live: function () {},
      });
      opened.onFile(function (file) {
        fileName = file.name || fileName;
      });
      onLocalChange = function () {
        opened.changed();
      };
    }).catch(function () {});
  }

  start();

  function needSong() {
    if (!song) throw new Error("BeepBox is still starting. Try again in a moment.");
    return song;
  }

  function summary() {
    return Object.assign(
      { file: fileName || null, playing: !!(song.synth && song.synth.playing) },
      beepboxTimeline(currentJson()),
    );
  }

  var tools = [
    {
      name: "timeline_read",
      description: "Read the open BeepBox song as a timeline in bars: each channel is a track (its kind, instruments and how many patterns it has) and each bar that plays a pattern is a clip, with the song's tempo (beats_per_minute), key, scale and beats per bar, which file it is in and whether it is playing. Pass full for the whole song as BeepBox's own JSON in timeline as well, the JSON timeline_write takes.",
      phrase: "Read the song",
    },
    {
      name: "timeline_write",
      description: "Replace the open song with BeepBox JSON in timeline, as timeline_read with full gives it. It is saved in the Space's file.",
      phrase: "Wrote the song",
    },
    {
      name: "play",
      description: "Play the song from where the playhead is.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      outputSchema: {
        type: "object",
        properties: { playing: { type: "boolean", description: "True: the song is playing." } },
        required: ["playing"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      phrase: "Played the song",
    },
    {
      name: "pause",
      description: "Pause the song.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      outputSchema: {
        type: "object",
        properties: { playing: { type: "boolean", description: "False: the song is paused." } },
        required: ["playing"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      phrase: "Paused the song",
    },
  ];

  function call(name, args) {
    var input = object(args);
    var current = needSong();
    switch (name) {
      case "timeline_read":
        return input.full ? Object.assign(summary(), { timeline: currentJson() }) : summary();
      case "timeline_write": {
        var json = object(input.timeline);
        if (!Array.isArray(json.channels)) throw new Error("The song has no channels. Read it with timeline_read and full, change its timeline JSON and pass it back whole.");
        var next = normalized(json);
        window.location.hash = next.toBase64String();
        return { ok: true };
      }
      case "play":
        current.performance.play();
        return { playing: true };
      case "pause":
        current.performance.pause();
        return { playing: false };
      default:
        throw new Error("BeepBox has no tool called " + name + ". Its tools are timeline_read, timeline_write, play and pause.");
    }
  }

  var verbs = {};
  var own = [];
  tools.forEach(function (tool) {
    var page = {
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema,
      outputSchema: tool.outputSchema,
      annotations: tool.annotations,
      phrase: tool.phrase,
      execute: function (input, options) { return call(tool.name, input, options || {}); },
    };
    if (tool.name.indexOf("timeline_") === 0) verbs[tool.name.slice("timeline_".length)] = page;
    else own.push(Object.assign({ name: tool.name }, page));
  });
  provideTimeline(verbs, own).catch(function () {});
})();
