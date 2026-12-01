import assert from "node:assert/strict";
import test from "node:test";
import { access, entryOf, homeOf, idOf, makerOf } from "./add_mcp.ts";
import { mcpProblems } from "./lib.ts";

test("a server's maker and home come from the names it is published under", () => {
  assert.equal(makerOf("io.github.github/github-mcp-server"), "github");
  assert.equal(makerOf("com.notion/mcp"), "notion.com");
  assert.equal(makerOf("app.linear.mcp/server"), "mcp.linear.app");
  assert.equal(homeOf("mcp.example.co.uk"), "example.co.uk");
  assert.equal(homeOf("MCP.Notion.com"), "notion.com");
  assert.equal(homeOf("api.mcp.example.com"), "example.com");
  assert.equal(homeOf("example.com"), "example.com");
});

test("a server's id stays an id however long or odd its name", () => {
  assert.equal(idOf("io.github.github/github-mcp-server"), "io-github-github-github-mcp-server");
  assert.equal(idOf("0x/mcp"), "x-0x-mcp");
  const long = idOf(`io.github.someone/${"very-long-name-".repeat(8)}`);
  assert.ok(long.length <= 63, long);
  assert.match(long, /^[a-z][a-z0-9-]*-[0-9a-f]{6}$/);
  assert.notEqual(long, idOf(`io.github.someone/${"very-long-name-".repeat(9)}`));
  assert.equal(idOf(`io.github.someone/${"very-long-name-".repeat(8)}`), long);
});

test("a registry entry becomes a listing that passes the registry's checks", () => {
  const item = {
    server: {
      name: "io.github.acme/acme-mcp",
      title: "Acme",
      description: "Query Acme's database from your agent",
      websiteUrl: "https://acme.example",
      remotes: [
        { type: "streamable-http", url: "https://mcp.acme.example/{tenant}" },
        { type: "sse", url: "https://mcp.acme.example/sse", headers: [{ name: "Authorization", isSecret: true }] },
        { type: "streamable-http", url: "https://mcp.acme.example/mcp" },
      ],
      packages: [
        { registryType: "oci", identifier: "acme/mcp", version: "1.0.0" },
        { registryType: "npm", identifier: "@acme/mcp", version: "1.2.0", transport: { type: "sse" } },
        {
          registryType: "pypi", identifier: "acme-mcp", version: "1.1.0",
          packageArguments: [{ type: "positional", value: "serve" }],
          environmentVariables: [{ name: "ACME_KEY", isSecret: true, isRequired: true }, { name: "ACME_REGION" }, { value: "x" }],
        },
        { registryType: "npm", identifier: "@acme/broken", version: "1", packageArguments: [{ type: "positional", isRequired: true }] },
        { registryType: "cargo", identifier: "acme", version: "1" },
      ],
    },
  };
  const entry = entryOf(item, 1234);
  assert.deepEqual(entry, {
    id: "io-github-acme-acme-mcp",
    name: "Acme",
    description: "Query Acme's database from your agent",
    maker: "acme",
    category: "integration",
    rank: 1234,
    homepage: "https://acme.example",
    remote: { url: "https://mcp.acme.example/mcp" },
    package: { type: "pypi", identifier: "acme-mcp", version: "1.1.0", args: ["serve"] },
    env: [{ name: "ACME_KEY", secret: true, required: true }, { name: "ACME_REGION", secret: false, required: false }],
    registry: { name: "io.github.acme/acme-mcp" },
  });
  assert.deepEqual(mcpProblems(entry), []);
});

test("a registry entry with nothing Misty can run lists no address and no package", () => {
  const entry = entryOf({ name: "com.example/tools", websiteUrl: "http://example.com", remotes: "none", packages: null });
  assert.equal(entry.name, "tools");
  assert.equal(entry.maker, "example.com");
  assert.equal(entry.category, "general");
  assert.equal("rank" in entry, false);
  assert.equal("homepage" in entry, false);
  assert.equal("remote" in entry, false);
  assert.equal("package" in entry, false);
  assert.equal("env" in entry, false);
  assert.notDeepEqual(mcpProblems(entry), []);
  const npm = entryOf({ name: "com.example/tools", packages: [{ registryType: "npm", identifier: "tools", version: "2.0.0", environmentVariables: [] }] });
  assert.deepEqual(npm.package, { type: "npm", identifier: "tools", version: "2.0.0" });
  assert.equal("env" in npm, false);
});

type Answer = { status?: number; json?: unknown; headers?: Record<string, string> };

function stubFetch(t: test.TestContext, routes: Record<string, Answer | "throw">) {
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${url}`;
    asked.push(key);
    const answer = routes[key];
    if (answer === "throw") throw new Error("offline");
    if (!answer) return new Response("missing", { status: 404 });
    return new Response(answer.json === undefined ? "" : JSON.stringify(answer.json), { status: answer.status ?? 200, headers: answer.headers });
  });
  return asked;
}

const server = "https://mcp.acme.example/mcp";
const oauth = {
  authorization_endpoint: "https://auth.acme.example/authorize",
  token_endpoint: "https://auth.acme.example/token",
  registration_endpoint: "https://auth.acme.example/register",
  code_challenge_methods_supported: ["S256"],
};

test("a hosted server that answers without a sign-in is open", async (t) => {
  stubFetch(t, { [`POST ${server}`]: { json: { jsonrpc: "2.0", id: 1, result: {} } } });
  assert.equal(await access(server), "open");
});

test("a hosted server that is down, errs or isn't an address is unreachable", async (t) => {
  stubFetch(t, { [`POST ${server}`]: "throw", "POST https://down.example/mcp": { status: 500 } });
  assert.equal(await access(server), "unreachable");
  assert.equal(await access("https://down.example/mcp"), "unreachable");
  assert.equal(await access("not a url"), "unreachable");
});

test("a server whose sign-in registers Misty with PKCE is keyless, found through its named metadata", async (t) => {
  const asked = stubFetch(t, {
    [`POST ${server}`]: { status: 401, headers: { "www-authenticate": 'Bearer resource_metadata="https://mcp.acme.example/meta"' } },
    "GET https://mcp.acme.example/meta": { json: { authorization_servers: ["https://auth.acme.example/"] } },
    "GET https://auth.acme.example/.well-known/oauth-authorization-server": { json: oauth },
  });
  assert.equal(await access(server), "keyless");
  assert.deepEqual(asked, [
    `POST ${server}`,
    "GET https://mcp.acme.example/meta",
    "GET https://auth.acme.example/.well-known/oauth-authorization-server",
  ]);
});

test("a server's sign-in is found at the well-known addresses when its challenge names none", async (t) => {
  const asked = stubFetch(t, {
    [`POST ${server}`]: { status: 401 },
    "GET https://mcp.acme.example/.well-known/oauth-protected-resource": { json: { authorization_servers: ["https://auth.acme.example/tenant"] } },
    "GET https://auth.acme.example/.well-known/openid-configuration/tenant": { json: { ...oauth, code_challenge_methods_supported: undefined } },
  });
  assert.equal(await access(server), "keyless");
  assert.deepEqual(asked, [
    `POST ${server}`,
    "GET https://mcp.acme.example/.well-known/oauth-protected-resource/mcp",
    "GET https://mcp.acme.example/.well-known/oauth-protected-resource",
    "GET https://auth.acme.example/.well-known/oauth-authorization-server/tenant",
    "GET https://auth.acme.example/tenant/.well-known/oauth-authorization-server",
    "GET https://auth.acme.example/.well-known/openid-configuration/tenant",
  ]);
});

test("a server that needs a client registered beforehand, or no PKCE, isn't keyless", async (t) => {
  const { registration_endpoint, ...noRegistration } = oauth;
  stubFetch(t, {
    [`POST ${server}`]: { status: 401 },
    "GET https://mcp.acme.example/.well-known/oauth-authorization-server": { json: noRegistration },
    "POST https://plain.example/mcp": { status: 401 },
    "GET https://plain.example/.well-known/oauth-authorization-server": { json: { ...oauth, code_challenge_methods_supported: ["plain"] } },
    "POST https://bare.example/mcp": { status: 401 },
    "GET https://bare.example/.well-known/oauth-authorization-server": { json: { issuer: "https://bare.example" } },
    "POST https://none.example/mcp": { status: 401 },
    "POST https://odd.example/mcp": { status: 401 },
    "GET https://odd.example/.well-known/oauth-protected-resource": { json: { authorization_servers: ["::not a url::"] } },
  });
  assert.equal(registration_endpoint.length > 0, true);
  assert.equal(await access(server), "needs_app");
  assert.equal(await access("https://plain.example/mcp"), "needs_app");
  assert.equal(await access("https://bare.example/mcp"), "unreachable");
  assert.equal(await access("https://none.example/mcp"), "unreachable");
  assert.equal(await access("https://odd.example/mcp"), "unreachable");
});
