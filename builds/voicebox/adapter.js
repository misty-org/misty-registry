import { connect } from "@misty/sdk";

(function () {
  "use strict";

  var LANGUAGES = ["zh", "en", "ja", "ko", "de", "fr", "ru", "pt", "es", "it", "he", "ar", "da", "el", "fi", "hi", "ms", "nl", "no", "pl", "sv", "sw", "tr"];

  function object(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }

  function server() {
    var url = window.__MISTY_APP_SERVER__;
    if (typeof url !== "string" || !url) throw new Error("Voicebox's server isn't running yet. Try again in a moment.");
    return url.replace(/\/+$/, "");
  }

  function failure(response, fallback) {
    return response.json().then(
      function (body) {
        var detail = object(body).detail;
        return new Error(typeof detail === "string" && detail ? detail : fallback);
      },
      function () { return new Error(fallback); },
    );
  }

  function request(path, options, fallback) {
    return fetch(server() + path, options).then(function (response) {
      if (response.ok) return response;
      return failure(response, fallback).then(function (error) { throw error; });
    });
  }

  var misty = null;
  connect({ applyTheme: false }).then(function (client) { misty = client; }, function () {});

  function voices() {
    return request("/profiles", {}, "Voicebox couldn't list its voices.")
      .then(function (response) { return response.json(); })
      .then(function (list) {
        return (Array.isArray(list) ? list : []).map(function (profile) {
          var item = object(profile);
          return {
            id: String(item.id || ""),
            name: String(item.name || ""),
            language: String(item.language || ""),
            kind: String(item.voice_type || ""),
            description: typeof item.description === "string" ? item.description : "",
          };
        });
      });
  }

  function findVoice(wanted) {
    return voices().then(function (list) {
      if (!list.length) throw new Error("Voicebox has no voices yet. Make one in Voicebox first.");
      if (!wanted) return list[0];
      var text = String(wanted).toLowerCase();
      var found = list.filter(function (voice) { return voice.id === wanted || voice.name.toLowerCase() === text; })[0];
      if (!found) throw new Error("Voicebox has no voice called " + wanted + ". list_voices shows the ones it has.");
      return found;
    });
  }

  function finished(id, signal) {
    return new Promise(function (resolve, reject) {
      var source = new EventSource(server() + "/generate/" + encodeURIComponent(id) + "/status");
      function stop() {
        source.close();
        if (signal) signal.removeEventListener("abort", aborted);
      }
      function aborted() {
        stop();
        reject(new Error("Stopped."));
      }
      if (signal) signal.addEventListener("abort", aborted, { once: true });
      source.onmessage = function (event) {
        var status;
        try {
          status = object(JSON.parse(event.data));
        } catch (error) {
          return;
        }
        if (status.status === "completed") {
          stop();
          resolve(status);
        } else if (status.status === "failed" || status.status === "not_found") {
          stop();
          reject(new Error(typeof status.error === "string" && status.error ? status.error : "Voicebox couldn't make that speech."));
        }
      };
      source.onerror = function () {
        if (source.readyState === EventSource.CLOSED) {
          stop();
          reject(new Error("Lost Voicebox while it was making the speech."));
        }
      };
    });
  }

  function recentSpeech(input) {
    var limit = Number.isInteger(input.limit) ? Math.min(Math.max(input.limit, 1), 20) : 10;
    return request("/history?limit=" + limit, {}, "Voicebox couldn't read its history.")
      .then(function (response) { return response.json(); })
      .then(function (body) {
        var items = Array.isArray(object(body).items) ? object(body).items : [];
        return {
          speech: items.map(function (entry) {
            var item = object(entry);
            return {
              id: String(item.id || ""),
              text: String(item.text || ""),
              voice: String(item.profile_name || ""),
              status: String(item.status || "completed"),
              seconds: typeof item.duration === "number" ? item.duration : null,
            };
          }),
          total: typeof object(body).total === "number" ? object(body).total : items.length,
        };
      });
  }

  function fileName(name, voice) {
    var base = typeof name === "string" && name.trim() ? name.trim() : voice.name + " speech";
    base = base.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Speech";
    return /\.(wav|mp3)$/i.test(base) ? base : base + ".wav";
  }

  var tools = [
    {
      name: "list_voices",
      title: "List voices",
      description: "List the voices Voicebox has, each with its id, name, language and kind (cloned, preset or designed). Use a voice's name or id in make_speech.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      outputSchema: {
        type: "object",
        properties: {
          voices: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                language: { type: "string" },
                kind: { type: "string" },
                description: { type: "string" },
              },
              required: ["id", "name", "language", "kind", "description"],
            },
          },
        },
        required: ["voices"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
      phrase: "Listed Voicebox's voices",
    },
    {
      name: "recent_speech",
      title: "Recent speech",
      description: "List the speech Voicebox made most recently, newest first, as its history shows it: each one's id, text, the voice that spoke, its status (loading_model, generating, completed or failed) and how many seconds it lasts.",
      inputSchema: {
        type: "object",
        properties: {
          limit: { type: "integer", minimum: 1, maximum: 20, description: "How many to list, 10 when left out." },
        },
        additionalProperties: false,
      },
      outputSchema: {
        type: "object",
        properties: {
          speech: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                text: { type: "string", description: "What was said." },
                voice: { type: "string", description: "The name of the voice that spoke." },
                status: { type: "string", description: "loading_model, generating, completed or failed." },
                seconds: { type: ["number", "null"], description: "How long the speech is, once it is made." },
              },
              required: ["id", "text", "voice", "status", "seconds"],
              additionalProperties: false,
            },
          },
          total: { type: "integer", description: "How much speech Voicebox's history holds in all." },
        },
        required: ["speech", "total"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
      phrase: "Read Voicebox's recent speech",
    },
    {
      name: "make_speech",
      title: "Make speech",
      description: "Speak a text in one of Voicebox's voices and save the audio as a file in the Space. The speech shows in Voicebox's history as it is made. Returns the saved file.",
      inputSchema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 50000, description: "What to say." },
          voice: { type: "string", description: "A voice's name or id from list_voices. Leave it out for the first voice." },
          language: { type: "string", enum: LANGUAGES, description: "The language of the text. Leave it out for the voice's own." },
          name: { type: "string", description: "The audio file's name in the Space. Leave it out to name it after the voice." },
        },
        required: ["text"],
        additionalProperties: false,
      },
      outputSchema: {
        type: "object",
        properties: {
          file: { type: "object", properties: { id: { type: "string" }, name: { type: "string" } }, required: ["id", "name"] },
          voice: { type: "string", description: "The name of the voice that spoke." },
          seconds: { type: "number", description: "How long the speech is." },
        },
        required: ["file", "voice"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      phrase: "Made speech",
    },
  ];

  function makeSpeech(input, signal) {
    if (typeof input.text !== "string" || !input.text.trim()) return Promise.reject(new Error("Give the text to speak."));
    if (!misty) return Promise.reject(new Error("Voicebox isn't connected to the Space yet. Try again in a moment."));
    return findVoice(input.voice).then(function (voice) {
      var language = typeof input.language === "string" && LANGUAGES.indexOf(input.language) >= 0
        ? input.language
        : LANGUAGES.indexOf(voice.language) >= 0 ? voice.language : "en";
      return request(
        "/generate",
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profile_id: voice.id, text: input.text, language: language }), signal: signal },
        "Voicebox couldn't start making that speech.",
      )
        .then(function (response) { return response.json(); })
        .then(function (generation) { return finished(String(object(generation).id || ""), signal); })
        .then(function (status) {
          return request("/audio/" + encodeURIComponent(status.id), { signal: signal }, "Voicebox made the speech but couldn't hand over its audio.")
            .then(function (response) {
              var mime = response.headers.get("Content-Type") || "audio/wav";
              return response.arrayBuffer().then(function (bytes) {
                var name = fileName(input.name, voice);
                if (/mpeg/.test(mime)) name = name.replace(/\.wav$/i, ".mp3");
                return misty.files.save({ name: name, mime: mime, data: new Uint8Array(bytes) });
              });
            })
            .then(function (saved) {
              var file = object(saved);
              return {
                file: { id: String(file.id || ""), name: String(file.name || "") },
                voice: voice.name,
                seconds: typeof status.duration === "number" ? status.duration : undefined,
              };
            });
        });
    });
  }

  function call(name, args, options) {
    var input = object(args);
    var signal = object(options).signal;
    switch (name) {
      case "list_voices":
        return voices().then(function (list) { return { voices: list }; });
      case "recent_speech":
        return recentSpeech(input);
      case "make_speech":
        return makeSpeech(input, signal);
      default:
        return Promise.reject(new Error("Voicebox has no tool called " + name + ". Its tools are list_voices, recent_speech and make_speech."));
    }
  }

  var context = document.modelContext;
  if (context && typeof context.registerTool === "function") {
    tools.forEach(function (tool) {
      context.registerTool({
        name: tool.name,
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema,
        outputSchema: tool.outputSchema,
        annotations: tool.annotations,
        phrase: tool.phrase,
        execute: function (input, options) { return call(tool.name, input, options || {}); },
      }).catch(function () {});
    });
  } else {
    window.mistyAdapter = { tools: tools, call: call };
  }
})();
