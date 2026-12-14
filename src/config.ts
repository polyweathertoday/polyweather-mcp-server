// Fixed endpoints and limits. Nothing here is a secret: the only credential,
// POLYWEATHER_API_KEY, is read from process.env in index.ts and never stored
// in code, logs or tool output.

export const VERSION = "1.0.1";
export const USER_AGENT = `polyweather-mcp/${VERSION}`;

export const SITE = "https://www.polyweather.today";
export const OPEN_API_BASE = `${SITE}/api/open/v1`;
export const PUB_BASE = `${SITE}/api/pub`;
export const DEVELOPERS_URL = `${SITE}/developers`;

/** Identical (tool, params) calls within this window share one upstream request. */
export const DEDUP_TTL_MS = 5_000;
/** Per-request timeout for upstream calls. */
export const REQUEST_TIMEOUT_MS = 15_000;
/** Longest client-side pause honoured after a 429 (Retry-After can be much longer for monthly quotas). */
export const MAX_COOLDOWN_MS = 15 * 60_000;
