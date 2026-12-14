// Offline smoke test: no request leaves this machine (fetch is stubbed for
// in-process checks; the stdio checks only list tools and trip validation).
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

const bin = new URL("../dist/index.js", import.meta.url).pathname;

// 0. One version everywhere: package.json, server.json (MCP Registry), the code.
{
  const { readFileSync } = await import("node:fs");
  const read = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
  const pkg = read("package.json");
  const srv = read("server.json");
  const { VERSION } = await import("../dist/config.js");
  assert.equal(srv.name, pkg.mcpName, "server.json name must equal package.json mcpName");
  for (const v of [srv.version, srv.packages[0].version, VERSION]) assert.equal(v, pkg.version);
  assert.equal(srv.packages[0].identifier, pkg.name);
  console.log(`ok  version ${pkg.version} consistent; mcpName ${pkg.mcpName}`);
}
const baseEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== "POLYWEATHER_API_KEY"));

async function listOverStdio(env) {
  const client = new Client({ name: "smoke", version: "0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [bin], env, stderr: "ignore" }));
  const { tools } = await client.listTools();
  return { client, names: tools.map((t) => t.name).sort() };
}

// 1. Tool exposure over the real stdio binary: the same tools with or without
// a key; without one, a call explains how to get a key and makes no request.
const ALL_TOOLS = ["get_latest_all_stations", "get_nws_climate", "get_raw_metar", "get_station_daily_high", "get_station_latest", "get_station_window"];
{
  const { client, names } = await listOverStdio(baseEnv);
  assert.deepEqual(names, ALL_TOOLS);
  const r = await client.callTool({ name: "get_station_latest", arguments: { city: "KLGA" } });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /free API key with 100 real-time MCP calls/);
  assert.match(r.content[0].text, /https:\/\/www\.polyweather\.today\/developers/);
  const bad = await client.callTool({ name: "get_station_latest", arguments: { city: "x" } });
  assert.equal(bad.isError, true, "invalid city must be rejected before any request");
  await client.close();
  console.log("ok  keyless: all tools listed; calls return the sign-up message");
}
{
  const { client, names } = await listOverStdio({ ...baseEnv, POLYWEATHER_API_KEY: "pmw_live_test" });
  assert.deepEqual(names, ALL_TOOLS);
  await client.close();
  console.log("ok  keyed: same 6 tools");
}

// 2. In-process behaviour with a stubbed fetch.
const calls = [];
let respond = () => new Response("{}", { status: 200 });
globalThis.fetch = async (url, init) => {
  calls.push({ url: String(url), headers: init.headers, redirect: init.redirect });
  return respond(String(url));
};
const { registerTools } = await import("../dist/tools.js");
const { resetCooldown } = await import("../dist/http.js");

async function connect(register) {
  const server = new McpServer({ name: "t", version: "0" });
  register(server);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "t", version: "0" });
  await client.connect(b);
  return client;
}
const text = (r) => r.content.map((c) => c.text).join("\n");

// No key in-process: no request at all.
const nokey = await connect((s) => registerTools(s, undefined));
{
  const r = await nokey.callTool({ name: "get_raw_metar", arguments: { city: "KLGA" } });
  assert.equal(r.isError, true);
  assert.equal(calls.length, 0, "no request without a key");
  console.log("ok  no key: no network request");
}

const pro = await connect((s) => registerTools(s, "pmw_live_secret"));
respond = () => Response.json({ city: "KLGA", daily_high_c: 4.1 });
{
  const r1 = await pro.callTool({ name: "get_station_latest", arguments: { city: "klga" } });
  const r2 = await pro.callTool({ name: "get_station_latest", arguments: { city: "KLGA" } });
  assert.equal(calls.length, 1, "identical call within 5 s must not hit the network");
  assert.equal(calls[0].url, "https://www.polyweather.today/api/open/v1/weather/KLGA/latest");
  assert.equal(calls[0].headers["User-Agent"], "polyweather-mcp/1.0.2");
  assert.equal(calls[0].redirect, "error");
  assert.equal(JSON.parse(r1.content[0].text).daily_high_c, 4.1);
  assert.match(text(r2), /Identical request/);
  await pro.callTool({ name: "get_station_daily_high", arguments: { city: "new-york" } });
  assert.equal(calls[1].url, "https://www.polyweather.today/api/open/v1/weather/new-york/daily-high");
  console.log("ok  api: dedup, UA, latest and daily-high URLs");
}

calls.length = 0;
let n = 0;
const errCase = async (status, body, headers, re) => {
  resetCooldown();
  respond = () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
  const r = await pro.callTool({ name: "get_raw_metar", arguments: { city: "KLGA", limit: ++n } }); // distinct params → no dedup
  assert.equal(r.isError, true);
  assert.match(text(r), re);
  assert.doesNotMatch(text(r), /pmw_live_secret/);
  return r;
};
await errCase(401, { error: "invalid_api_key" }, {}, /rejected POLYWEATHER_API_KEY.*developers/);
await errCase(402, { error: "no_active_api_plan" }, {}, /No active PolyWeather API plan/);
await errCase(
  402,
  { error: "trial_exhausted", message: "Your 100 free MCP calls have been used. Upgrade to Basic or Pro at https://www.polyweather.today/developers for higher monthly quotas and full API access." },
  {},
  /^Your 100 free MCP calls have been used\. Upgrade to Basic or Pro at https:\/\/www\.polyweather\.today\/developers.*\(HTTP 402, trial_exhausted\)/,
);
await errCase(403, { error: "ip_not_allowed", detail: "203.0.113.7" }, {}, /203\.0\.113\.7.*developers/);
await errCase(403, { error: "plan_upgrade_required", detail: "multi-city /weather/latest requires API Pro" }, {}, /requires API Pro.*developers/);
await errCase(403, "Forbidden\n", { "x-vercel-mitigated": "deny" }, /firewall blocked/);
const metarCall = calls.find((c) => c.url.endsWith("/metar?limit=1"));
assert.equal(metarCall.headers.Authorization, "Bearer pmw_live_secret");

// 429 starts a client-side cooldown: the next distinct call makes no request.
await errCase(429, { error: "rate_limited", scope: "per-minute" }, { "Retry-After": "42" }, /per-minute rate limit.*42 s.*developers/);
const before = calls.length;
const r = await pro.callTool({ name: "get_station_window", arguments: { city: "EGLC" } });
assert.equal(calls.length, before, "no request during 429 cooldown");
assert.match(text(r), /rate limit/);
console.log("ok  api: bearer auth, 401/402/403/firewall/429 messages, 429 cooldown, key never echoed");

resetCooldown();
await nokey.close();
await pro.close();
console.log("all smoke checks passed");
