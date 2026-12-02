import { connect } from "@misty/sdk";

(function () {
  "use strict";

  var MOST_ROWS = 200;
  var KINDS = ["MANGA", "NOVEL", "ANIME"];
  var PAGES = { home: "/", library: "/library", browse: "/browse", downloads: "/downloads", recent: "/recent", extensions: "/extensions", settings: "/settings" };

  function object(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }

  function text(value) {
    return typeof value === "string" ? value.trim() : "";
  }

  function moku() {
    var published = window.mistyMoku;
    if (!published || !published.tsunagu) throw new Error("Moku is still starting. Try again in a moment.");
    return published;
  }

  function connected() {
    var current = moku();
    var status = current.status();
    if (status === "auth-required") throw new Error("Moku's server asks for its password. The person signs in to it in Moku first.");
    if (status !== "ready" && status !== "locked") {
      throw new Error("Moku can't reach its Tsunagu server at " + current.serverUrl() + ". The person starts Tsunagu on this computer with Misty allowed in its tsunagu.toml (allowed_origins = \"misty-app://moku,http://misty-app.moku.localhost\"), then Moku connects on its own.");
    }
    return current;
  }

  function kindOf(value) {
    if (value === undefined || value === null || value === "") return undefined;
    var kind = String(value).toUpperCase();
    if (KINDS.indexOf(kind) < 0) throw new Error("kind is manga, novel or anime.");
    return kind;
  }

  function lower(kind) {
    return typeof kind === "string" ? kind.toLowerCase() : null;
  }

  function titleRow(entry) {
    return {
      title_id: String(entry.id),
      title: entry.title,
      kind: lower(entry.contentType),
      source: entry.sourceName || entry.extensionName || null,
      status: entry.status || null,
      unread: typeof entry.unreadCount === "number" ? entry.unreadCount : null,
      chapters: typeof entry.chapterCount === "number" ? entry.chapterCount : null,
    };
  }

  function needTitle(input) {
    var id = text(input.title_id);
    if (!id) throw new Error("Give the title_id from library_list, search or title_details.");
    return id;
  }

  async function titleOf(current, input) {
    var id = text(input.title_id);
    if (!id && text(input.source_id) && text(input.external_id)) {
      var info = await current.tsunagu.mangaInfo(text(input.source_id), text(input.external_id), false);
      id = info && info.id ? String(info.id) : "";
    }
    if (!id) throw new Error("Give a title_id, or a search result's source_id and external_id.");
    var entry = await current.tsunagu.libraryEntry(id);
    if (!entry) throw new Error("Moku's server has no title " + id + ".");
    return entry;
  }

  var tools = [
    {
      name: "moku_status",
      title: "Moku's state",
      description: "Whether Moku is connected to its Tsunagu server, the server's address, and the page Moku shows now.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true },
      phrase: "Looked at Moku",
    },
    {
      name: "library_list",
      title: "List the library",
      description: "The titles in the person's library, newest first, with how many chapters each has unread. Filter by kind (manga, novel or anime) or by words in the title.",
      inputSchema: {
        type: "object",
        properties: {
          kind: { type: "string", enum: ["manga", "novel", "anime"], description: "Only titles of this kind." },
          query: { type: "string", description: "Only titles whose name contains these words." },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
      phrase: "Read the library",
    },
    {
      name: "sources_list",
      title: "List the sources",
      description: "The sources installed on Moku's server, which search reads from: each one's source_id, name, kind and language.",
      inputSchema: {
        type: "object",
        properties: { kind: { type: "string", enum: ["manga", "novel", "anime"], description: "Only sources of this kind." } },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
      phrase: "Read the sources",
    },
    {
      name: "search",
      title: "Search a source",
      description: "Search one installed source for titles. Each result has its source_id and external_id, which title_details, open and library_add take.",
      inputSchema: {
        type: "object",
        properties: {
          source_id: { type: "string", description: "A source_id from sources_list." },
          query: { type: "string", description: "What to search for." },
          page: { type: "integer", minimum: 1, description: "The page of results, from 1." },
        },
        required: ["source_id", "query"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
      phrase: "Searched a source",
    },
    {
      name: "title_details",
      title: "Read a title",
      description: "One title's details and its chapters, each with its chapter_id, number, name and whether it has been read. Give its title_id, or a search result's source_id and external_id.",
      inputSchema: {
        type: "object",
        properties: {
          title_id: { type: "string" },
          source_id: { type: "string" },
          external_id: { type: "string" },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
      phrase: "Read a title",
    },
    {
      name: "open",
      title: "Open in Moku",
      description: "Show something in Moku: one of its pages (home, library, browse, downloads, recent, extensions, settings), a title's page (title_id, or source_id and external_id), or a chapter in the reader (title_id and chapter_id).",
      inputSchema: {
        type: "object",
        properties: {
          page: { type: "string", enum: Object.keys(PAGES) },
          title_id: { type: "string" },
          source_id: { type: "string" },
          external_id: { type: "string" },
          chapter_id: { type: "string" },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      phrase: "Opened it in Moku",
    },
    {
      name: "library_add",
      title: "Add to the library",
      description: "Add a title to the person's library. Give its title_id, or a search result's source_id and external_id.",
      inputSchema: {
        type: "object",
        properties: {
          title_id: { type: "string" },
          source_id: { type: "string" },
          external_id: { type: "string" },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      phrase: "Added it to the library",
    },
    {
      name: "library_remove",
      title: "Take out of the library",
      description: "Take a title out of the person's library. Its reading progress stays on the server.",
      inputSchema: {
        type: "object",
        properties: { title_id: { type: "string" } },
        required: ["title_id"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      phrase: "Took it out of the library",
    },
    {
      name: "mark_read",
      title: "Mark chapters read",
      description: "Mark chapters of a title read, or unread with read false. chapter_ids come from title_details.",
      inputSchema: {
        type: "object",
        properties: {
          title_id: { type: "string" },
          chapter_ids: { type: "array", items: { type: "string" }, minItems: 1 },
          read: { type: "boolean", description: "False marks them unread. Read unless said." },
        },
        required: ["title_id", "chapter_ids"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      phrase: "Marked chapters",
    },
  ];

  async function call(name, args) {
    var input = object(args);
    if (name === "moku_status") {
      var shown = moku();
      return { status: shown.status(), server: shown.serverUrl(), page: shown.route() };
    }
    var current = connected();
    var api = current.tsunagu;
    switch (name) {
      case "library_list": {
        var query = text(input.query).toLowerCase();
        var entries = (await api.library(kindOf(input.kind))).filter(function (entry) {
          return entry.inLibrary && (!query || String(entry.title).toLowerCase().indexOf(query) >= 0);
        });
        return { total: entries.length, titles: entries.slice(0, MOST_ROWS).map(titleRow) };
      }
      case "sources_list": {
        var kind = kindOf(input.kind);
        var sources = (await api.installedExtensions()).filter(function (source) {
          return source.enabled !== false && (!kind || source.contentType === kind);
        });
        return {
          sources: sources.map(function (source) {
            return { source_id: String(source.id), name: source.displayName || source.name, kind: lower(source.contentType), language: source.lang };
          }),
        };
      }
      case "search": {
        var sourceId = text(input.source_id);
        var words = text(input.query);
        if (!sourceId || !words) throw new Error("Give a source_id from sources_list and what to search for.");
        var page = Number.isInteger(input.page) && input.page > 0 ? input.page : 1;
        var response = await api.search(sourceId, words, page);
        return {
          has_next_page: !!response.hasNextPage,
          results: (response.results || []).slice(0, MOST_ROWS).map(function (result) {
            return { source_id: sourceId, external_id: result.externalId, title: result.title, status: result.status || null, in_library: !!result.inLibrary };
          }),
        };
      }
      case "title_details": {
        var entry = await titleOf(current, input);
        var read = {};
        (entry.readingProgress || []).forEach(function (progress) {
          if (progress.completed) read[progress.chapterId] = true;
        });
        var chapters = entry.chapters || [];
        return Object.assign(titleRow(entry), {
          author: entry.author || null,
          description: entry.description || null,
          genres: entry.genres || [],
          in_library: !!entry.inLibrary,
          chapter_count: chapters.length,
          chapters: chapters.slice(0, MOST_ROWS * 5).map(function (chapter) {
            return { chapter_id: String(chapter.id), number: chapter.number, name: chapter.title || null, read: !!(chapter.completed || read[chapter.id]) };
          }),
        });
      }
      case "open": {
        if (input.page !== undefined) {
          if (!Object.prototype.hasOwnProperty.call(PAGES, input.page)) throw new Error("page is one of " + Object.keys(PAGES).join(", ") + ".");
          await current.goto(PAGES[input.page]);
          return { page: current.route() };
        }
        var chapterId = text(input.chapter_id);
        if (chapterId) {
          await current.goto("/media/" + encodeURIComponent(needTitle(input)) + "/" + encodeURIComponent(chapterId));
          return { page: current.route() };
        }
        var href = text(input.source_id) && text(input.external_id)
          ? current.seriesHref({ extensionId: text(input.source_id), sourceEntryId: text(input.external_id), mediaId: text(input.title_id) || undefined })
          : current.seriesHref({ mediaId: needTitle(input) });
        await current.goto(href);
        return { page: current.route() };
      }
      case "library_add": {
        var adding = await titleOf(current, input);
        await api.addToLibrary(String(adding.id));
        current.reloadLibrary();
        return { title_id: String(adding.id), in_library: true };
      }
      case "library_remove": {
        var removing = needTitle(input);
        await api.removeFromLibrary(removing);
        current.reloadLibrary();
        return { title_id: removing, in_library: false };
      }
      case "mark_read": {
        var titleId = needTitle(input);
        var ids = Array.isArray(input.chapter_ids) ? input.chapter_ids.map(String).filter(Boolean) : [];
        if (!ids.length) throw new Error("Give the chapter_ids to mark, from title_details.");
        var marked = await api.markChaptersRead(titleId, ids, input.read !== false);
        current.reloadLibrary();
        return { marked: (marked || []).length, read: input.read !== false };
      }
      default:
        throw new Error("Moku has no tool called " + name + ". Its tools are " + tools.map(function (tool) { return tool.name; }).join(", ") + ".");
    }
  }

  connect({ applyTheme: false }).catch(function () {});

  var context = document.modelContext;
  if (context && typeof context.registerTool === "function") {
    tools.forEach(function (tool) {
      context.registerTool({
        name: tool.name,
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: tool.annotations,
        phrase: tool.phrase,
        execute: function (input) { return call(tool.name, input); },
      }).catch(function () {});
    });
  } else {
    window.mistyIntegration = { tools: tools, call: call };
  }
})();
