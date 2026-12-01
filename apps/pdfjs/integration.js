import { connect, openDocument } from "@misty/sdk";
import { pdfFind, pdfPageNumber, pdfText, providePages } from "@misty/sdk/pages";

var MistySDK = { connect: connect, openDocument: openDocument };

(function () {
  "use strict";

  var MIME = "application/pdf";
  var SAVE_AFTER_MS = 1500;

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

  function quiet() {
    var options = window.PDFViewerApplicationOptions;
    if (!options || typeof options.set !== "function") return;
    options.set("defaultUrl", "");
    options.set("disableHistory", true);
  }

  document.addEventListener("webviewerloaded", quiet);

  var viewerReady = deferred();
  var viewer = null;
  var misty = null;
  var room = null;
  var file = null;
  var opening = Promise.resolve();

  window.addEventListener("load", function () {
    var found = window.PDFViewerApplication;
    if (!found || !found.initializedPromise) {
      viewerReady.reject(new Error("PDF.js didn't start."));
      return;
    }
    found.initializedPromise.then(function () { viewerReady.resolve(found); });
  });

  function storage() {
    var pdf = viewer && viewer.pdfDocument;
    return pdf ? pdf.annotationStorage : null;
  }

  function modified() {
    var store = storage();
    return !!(store && store.modified);
  }

  var opened = null;

  function watchEdits() {
    var store = storage();
    if (!store || store.mistyWatched) return;
    store.mistyWatched = true;
    var original = store.onSetModified;
    store.onSetModified = function () {
      if (typeof original === "function") original.apply(this, arguments);
      if (opened) opened.changed();
    };
  }

  function show(data, page) {
    opening = opening.then(function () {
      return viewer.open({ data: new Uint8Array(data) }).then(function () {
        watchEdits();
        if (page && viewer.pagesCount >= page) viewer.page = page;
      });
    });
    return opening;
  }

  function joinRoom(fileId) {
    try {
      room = misty.room("file:" + fileId);
    } catch (error) {
      room = null;
      return;
    }
    var publish = function () {
      if (room && room.awareness) room.awareness.setLocalStateField("pdf", { page: viewer.page });
    };
    viewer.eventBus.on("pagechanging", publish);
    Promise.resolve(room.ready || room.synced).then(publish).catch(function () {});
  }

  function people() {
    if (!room || !room.awareness) return [];
    var mine = room.awareness.clientID;
    var found = [];
    room.awareness.getStates().forEach(function (state, clientId) {
      if (clientId === mine) return;
      var who = room.identity ? room.identity(clientId) : null;
      var pdf = object(object(state).pdf);
      found.push({ name: who ? who.name : "Someone", page: typeof pdf.page === "number" ? pdf.page : null });
    });
    return found;
  }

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
    Promise.all([viewerReady.promise, connected]).then(function (results) {
      viewer = results[0];
      misty = results[1];
      viewer.eventBus.on("documentloaded", watchEdits);
      if (!misty) return;
      var permissions = Array.isArray(misty.permissions) ? misty.permissions : [];
      var joined = false;
      opened = module.openDocument(misty, {
        extension: ".pdf",
        mime: MIME,
        name: "Document",
        liveRooms: false,
        saveAfterMs: SAVE_AFTER_MS,
        load: function () {},
        serialize: function () { return new Uint8Array(0); },
        current: function () {
          var pdf = viewer.pdfDocument;
          if (!pdf) throw new Error("No PDF is open.");
          return pdf.saveDocument();
        },
        show: function (data, shown) {
          document.title = shown.name;
          return show(data, viewer.page);
        },
        live: function () {},
      });
      opened.onFile(function (shown) {
        file = shown;
        var store = storage();
        if (store && typeof store.resetModified === "function") store.resetModified();
        if (!joined && permissions.indexOf("rooms") >= 0) {
          joined = true;
          joinRoom(shown.id);
        }
      });
    }).catch(function () {});
  }

  start();

  function needDocument() {
    if (!viewer || !viewer.pdfDocument) throw new Error("No PDF is open yet. Open one from the Space's files.");
    return viewer.pdfDocument;
  }

  var tools = [
    {
      name: "pages_read",
      description: "Read what PDF is open: its file name, title, number of pages, the page in view, whether it has markup not yet saved, and which page each other person with it open is on.",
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
    },
    {
      name: "pages_text",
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
    },
    {
      name: "pages_find",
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
    },
    {
      name: "pages_go",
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
    },
  ];

  function call(name, args) {
    var input = object(args);
    switch (name) {
      case "pages_read": {
        var pdf = needDocument();
        return pdf.getMetadata().catch(function () { return {}; }).then(function (meta) {
          var info = object(object(meta).info);
          return {
            file: file ? file.name : null,
            title: info.Title || null,
            pages: pdf.numPages,
            page: viewer.page,
            unsaved: modified(),
            people: people(),
          };
        });
      }
      case "pages_text":
        return pdfText(needDocument(), input.page, input.through);
      case "pages_find":
        return pdfFind(needDocument(), input.text);
      case "pages_go": {
        viewer.page = pdfPageNumber(needDocument(), input.page);
        return { page: viewer.page };
      }
      default:
        throw new Error("PDF.js has no tool called " + name + ". Its tools are pages_read, pages_text, pages_find and pages_go.");
    }
  }

  var verbs = {};
  tools.forEach(function (tool) {
    verbs[tool.name.slice("pages_".length)] = {
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema,
      outputSchema: tool.outputSchema,
      annotations: tool.annotations,
      phrase: tool.phrase,
      execute: function (input, options) { return call(tool.name, input, options || {}); },
    };
  });
  providePages(verbs).catch(function () {});
})();
