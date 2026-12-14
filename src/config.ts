// Fixed endpoints and limits. Nothing here is a secret: the only credential,
// POLYWEATHER_API_KEY, is read from process.env in index.ts and never stored
// in code, logs or tool output.

export const VERSION = "1.0.2";
export const USER_AGENT = `polyweather-mcp/${VERSION}`;

export const SITE = "https://www.polyweather.today";
export const OPEN_API_BASE = `${SITE}/api/open/v1`;
export const DEVELOPERS_URL = `${SITE}/developers`;

/** Shown when a tool is called without POLYWEATHER_API_KEY. */
export const MISSING_KEY_MESSAGE =
  `PolyWeather needs an API key. Sign up at ${DEVELOPERS_URL} to get a free API key with 100 real-time MCP calls, ` +
  "then set POLYWEATHER_API_KEY in your MCP client's config for this server and restart the client.";

/** Identical (tool, params) calls within this window share one upstream request. */
export const DEDUP_TTL_MS = 5_000;
/** Per-request timeout for upstream calls. */
export const REQUEST_TIMEOUT_MS = 15_000;
/** Longest client-side pause honoured after a 429 (Retry-After can be much longer for monthly quotas). */
export const MAX_COOLDOWN_MS = 15 * 60_000;
