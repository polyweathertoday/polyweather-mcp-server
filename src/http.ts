import { DEVELOPERS_URL, MAX_COOLDOWN_MS, REQUEST_TIMEOUT_MS, USER_AGENT } from "./config.js";

export type ApiResult =
  | { ok: true; data: unknown }
  | { ok: false; status?: number; message: string };

// After a 429, no outbound request is made until this time: the server has
// said "slow down", so retrying immediately only burns the caller's quota.
let cooldownUntil = 0;

/** GET a PolyWeather JSON endpoint. Never throws; never puts the key in a message. */
export async function getJson(url: string, apiKey?: string): Promise<ApiResult> {
  const now = Date.now();
  if (now < cooldownUntil) {
    return { ok: false, status: 429, message: rateLimitMessage(Math.ceil((cooldownUntil - now) / 1000), null, !!apiKey) };
  }

  const headers: Record<string, string> = { "User-Agent": USER_AGENT, Accept: "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  let res: Response;
  try {
    res = await fetch(url, {
      headers,
      // A redirect is never expected; refusing it guarantees the bearer key is
      // only ever sent to the URL built here.
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (e) {
    const reason = e instanceof Error && e.name === "TimeoutError" ? `timed out after ${REQUEST_TIMEOUT_MS / 1000} s` : errText(e);
    return { ok: false, message: `Could not reach PolyWeather (${reason}). Check your network connection and try again.` };
  }

  const text = await res.text().catch(() => "");
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }

  if (res.ok) {
    if (body === null) return { ok: false, status: res.status, message: "PolyWeather returned an unexpected non-JSON response." };
    return { ok: true, data: body };
  }
  return { ok: false, status: res.status, message: describeError(res, body, !!apiKey) };
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function field(body: unknown, key: string): string | undefined {
  if (body && typeof body === "object" && key in body) {
    const v = (body as Record<string, unknown>)[key];
    return v == null ? undefined : String(v);
  }
  return undefined;
}

function rateLimitMessage(retrySec: number | null, scope: string | undefined | null, keyed: boolean): string {
  const wait = retrySec ? ` Retry in about ${formatWait(retrySec)}.` : " Wait a minute before retrying.";
  const which = scope === "monthly" ? "monthly request quota" : scope === "per-minute" ? "per-minute rate limit" : "rate limit";
  const upgrade = keyed
    ? `Limits: free key 30 req/min, API Basic 60 req/min, API Pro 300 req/min; upgrade or check usage at ${DEVELOPERS_URL}.`
    : `Get an API key at ${DEVELOPERS_URL}.`;
  return `PolyWeather ${which} reached (HTTP 429).${wait} Do not retry in a loop: data updates about once a minute. ${upgrade}`;
}

function formatWait(sec: number): string {
  if (sec < 120) return `${sec} s`;
  if (sec < 7200) return `${Math.round(sec / 60)} min`;
  if (sec < 172800) return `${Math.round(sec / 3600)} h`;
  return `${Math.round(sec / 86400)} days`;
}

function describeError(res: Response, body: unknown, keyed: boolean): string {
  const status = res.status;
  const code = field(body, "error");
  const detail = field(body, "detail");

  // Vercel Firewall refusal: plain-text "Forbidden", never reaches the API.
  if (status === 403 && res.headers.get("x-vercel-mitigated")) {
    return (
      "PolyWeather's firewall blocked this request (HTTP 403) before it reached the API. " +
      "This is usually about the network you are calling from (VPN, proxy or datacenter IP). " +
      `Try another network, or contact PolyWeather via ${DEVELOPERS_URL}.`
    );
  }

  switch (status) {
    case 401:
      if (code === "key_revoked") return `Your POLYWEATHER_API_KEY has been revoked (HTTP 401). Create a new key at ${DEVELOPERS_URL} and update your MCP config.`;
      if (code === "missing_api_key") return `No API key reached PolyWeather (HTTP 401). Set POLYWEATHER_API_KEY in your MCP config; get a free key with 100 calls at ${DEVELOPERS_URL}.`;
      return `PolyWeather rejected POLYWEATHER_API_KEY (HTTP 401${code ? `, ${code}` : ""}). Check that the full pmw_live_… key is set, or create a new one at ${DEVELOPERS_URL}.`;
    case 402: {
      // trial_exhausted carries the server's own message with the upgrade link: show it as is.
      const message = field(body, "message");
      if (message) return `${message} (HTTP 402${code ? `, ${code}` : ""})`;
      if (code === "trial_exhausted") return `Your 100 free MCP calls have been used (HTTP 402). Upgrade to Basic or Pro at ${DEVELOPERS_URL}.`;
      return `No active PolyWeather API plan on this key's account (HTTP 402, ${code ?? "no_active_api_plan"}). Renew or choose a plan at ${DEVELOPERS_URL}.`;
    }
    case 403:
      if (code === "ip_not_allowed") {
        return (
          `This API key is bound to fixed IP addresses and this request came from ${detail ?? "an IP that is not on its list"} (HTTP 403). ` +
          `Add that IP to the key's allowlist at ${DEVELOPERS_URL} (keys allow 1 IP on Basic, up to 3 on Pro).`
        );
      }
      if (code === "key_has_no_bound_ip") return `This API key has no bound IP yet, so it cannot be used (HTTP 403). Add your machine's public IP to the key at ${DEVELOPERS_URL}.`;
      if (code === "plan_upgrade_required") return `${detail ?? "This endpoint requires API Pro"} (HTTP 403). Upgrade at ${DEVELOPERS_URL}.`;
      return `PolyWeather refused this request (HTTP 403${code ? `, ${code}` : ""}). See ${DEVELOPERS_URL} for access requirements.`;
    case 404:
      if (code === "no_climate_data") return `${detail ?? "No NWS climate data for this station"}. NWS climate data covers US stations only (KNYC, KMDW, KDFW and others).`;
      if (code === "unknown_city" || code === "unknown icao") return `PolyWeather does not cover "${detail ?? "this station"}". Use a supported ICAO code (e.g. KLGA, EGLC, RJTT) or a polyweather.today city slug.`;
      return `Not found (HTTP 404${code ? `, ${code}` : ""}).`;
    case 429: {
      const retry = Number(res.headers.get("retry-after"));
      const retrySec = Number.isFinite(retry) && retry > 0 ? Math.ceil(retry) : 60;
      cooldownUntil = Date.now() + Math.min(retrySec * 1000, MAX_COOLDOWN_MS);
      return rateLimitMessage(retrySec, field(body, "scope"), keyed);
    }
    default:
      if (status >= 500) return `PolyWeather is temporarily unavailable (HTTP ${status}${code ? `, ${code}` : ""}). Try again in a minute.`;
      return `PolyWeather request failed (HTTP ${status}${code ? `, ${code}` : ""}).`;
  }
}

/** Test hook: clear the 429 cooldown. */
export function resetCooldown(): void {
  cooldownUntil = 0;
}
