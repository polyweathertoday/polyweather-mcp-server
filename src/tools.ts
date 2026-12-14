import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { DEDUP_TTL_MS, DEVELOPERS_URL, OPEN_API_BASE, PUB_BASE } from "./config.js";
import { DedupCache, dedupKey } from "./dedup.js";
import { getJson, type ApiResult } from "./http.js";
import { summarizePublic } from "./public-summary.js";

const cache = new DedupCache<ApiResult>(DEDUP_TTL_MS);

const FREE_TIER_NOTE =
  "Note: this is PolyWeather's free public view. The runway-sensor feed is held back 10 minutes " +
  "and the nowcast is omitted. Real-time 0.1 °C runway-sensor readings, NWS climate reports " +
  "and multi-city /latest require a POLYWEATHER_API_KEY from " +
  `${DEVELOPERS_URL}.`;

const DEDUP_NOTE = `(Identical request made within the last ${DEDUP_TTL_MS / 1000} s: returning that result. Data updates about once a minute.)`;

const json = (v: unknown) => JSON.stringify(v, null, 2);

function ok(data: unknown, notes: string[]): CallToolResult {
  const content: CallToolResult["content"] = [{ type: "text", text: json(data) }];
  for (const n of notes) content.push({ type: "text", text: n });
  return { content };
}

function fail(message: string, notes: string[] = []): CallToolResult {
  return { isError: true, content: [{ type: "text", text: [message, ...notes].join("\n") }] };
}

/** Run one upstream GET through the de-dup cache and shape it into a tool result. */
async function call(
  tool: string,
  params: Record<string, unknown>,
  url: string,
  apiKey: string | undefined,
  opts: { transform?: (data: unknown) => unknown; note?: string } = {},
): Promise<CallToolResult> {
  const { value, cached } = await cache.run(dedupKey(tool, params), () => getJson(url, apiKey));
  const notes = [cached ? DEDUP_NOTE : "", opts.note ?? ""].filter(Boolean);
  if (!value.ok) return fail(value.message, notes);
  return ok(opts.transform ? opts.transform(value.data) : value.data, notes);
}

const cityCode = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9-]{3,40}$/, "an ICAO code such as KLGA or a polyweather.today city slug")
  .describe("Station ICAO code (e.g. KLGA, EGLC, RJTT) or polyweather.today city slug (e.g. new-york).");

const normCity = (c: string) => (/^[A-Za-z]{4}$/.test(c) ? c.toUpperCase() : c.toLowerCase());
const cityUrl = (city: string, resource: string) => `${OPEN_API_BASE}/weather/${encodeURIComponent(city)}/${resource}`;

/** Full API tools, registered only when POLYWEATHER_API_KEY is set. */
export function registerProTools(server: McpServer, apiKey: string): void {
  server.registerTool(
    "get_latest_all_stations",
    {
      title: "Latest readings, all stations",
      description:
        "Latest runway-sensor temperature, latest METAR temperature and today's running daily high for every PolyWeather city, in one call. Requires an API Pro plan.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => call("get_latest_all_stations", {}, `${OPEN_API_BASE}/weather/latest`, apiKey),
  );

  server.registerTool(
    "get_station_window",
    {
      title: "Minute-by-minute runway temperatures",
      description:
        "Rolling window (up to the last 90-120 readings) of minute-level runway-sensor temperatures for one airport, newest first, with per-runway-end values and their mean in °C. Rolling window only: no older history.",
      inputSchema: {
        city: cityCode,
        limit: z.number().int().min(1).max(120).optional().describe("Number of readings to return (1-120, default 90)."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ city, limit }) => {
      const c = normCity(city);
      const qs = limit ? `?limit=${limit}` : "";
      return call("get_station_window", { city: c, limit }, cityUrl(c, "window") + qs, apiKey);
    },
  );

  server.registerTool(
    "get_raw_metar",
    {
      title: "Recent METARs",
      description:
        "Recent METAR reports for one airport as published on aviationweather.gov, newest first: parsed temperature (0.1 °C from the T-group where reported) plus the raw METAR text.",
      inputSchema: {
        city: cityCode,
        limit: z.number().int().min(1).max(24).optional().describe("Number of METARs to return (1-24, default 8)."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ city, limit }) => {
      const c = normCity(city);
      const qs = limit ? `?limit=${limit}` : "";
      return call("get_raw_metar", { city: c, limit }, cityUrl(c, "metar") + qs, apiKey);
    },
  );

  server.registerTool(
    "get_nws_climate",
    {
      title: "NWS climate data (US stations)",
      description:
        "NWS climate data for a US station (e.g. KNYC Central Park, KMDW Chicago Midway, KDFW Dallas/Fort Worth): Daily Climate Report (preliminary and final), Daily Summary Message, METAR 6-hour and 24-hour max/min groups, and the latest METAR, on the local-standard-time climate day used by Kalshi-style settlement. Requires an API Pro plan.",
      inputSchema: { station: cityCode.describe("US station ICAO code, e.g. KNYC, KMDW, KDFW.") },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ station }) => {
      const s = normCity(station);
      return call("get_nws_climate", { station: s }, cityUrl(s, "climate"), apiKey);
    },
  );
}

/** The single keyless tool: one station from the free public endpoint. */
export function registerPublicTools(server: McpServer): void {
  server.registerTool(
    "get_station_public_weather",
    {
      title: "Station weather (free public view)",
      description:
        "Free, no-key weather for ONE airport station from PolyWeather: recent METARs (temperature + raw text), today's running high, yesterday's high, conditions and the runway-sensor reading (held back 10 minutes). US NWS climate stations (KNYC, KMDW, KDFW) return their latest METAR and 6-hour max/min groups. One station per call; not every station is in the free tier.",
      inputSchema: {
        icao: z
          .string()
          .trim()
          .regex(/^[A-Za-z]{4}$/, "a 4-letter ICAO station code such as KLGA")
          .describe("4-letter ICAO station code, e.g. KLGA, KNYC, EGLC, RJTT."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ icao }) => {
      const code = icao.toUpperCase();
      return call("get_station_public_weather", { icao: code }, `${PUB_BASE}/${code}`, undefined, {
        transform: (d) => summarizePublic(code, d),
        note: FREE_TIER_NOTE,
      });
    },
  );
}
