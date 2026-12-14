# @polyweathertoday/mcp-server

An [MCP](https://modelcontextprotocol.io) server that gives AI assistants (Claude Code, Claude Desktop, Cursor and others) access to [PolyWeather](https://www.polyweather.today) data. It covers airport METARs with 0.1 °C T-group temperatures, minute-level runway-sensor temperatures, running daily highs and NWS climate reports, which are the inputs that settle weather prediction markets.

It runs locally over stdio, has no dependencies beyond the MCP SDK and zod, and makes read-only `GET` requests to `www.polyweather.today` only.

## Get a free API key: 100 MCP calls on sign-up

Sign in at **https://www.polyweather.today/developers** and your API key is ready instantly: **100 real-time calls, every tool, no card**. The free key works from any network, so it is fine on a laptop.

When the 100 calls are used, tools return the upgrade link. Plans for servers and bots:

| | Free key | API Basic ($49/mo) | API Pro ($99/mo) |
|---|---|---|---|
| Calls | 100 in total | 60/min · 100,000/mo | 300/min · 1,000,000/mo |
| Data | Real time | Real time | Real time |
| Works from | Any IP | 1 fixed IP | Up to 3 fixed IPs |
| All-stations and NWS climate tools | Yes | — | Yes |

Paid keys are locked to fixed IP addresses: add the public IP of the machine that runs this server to the key's allowlist.

### Tools

| Tool | What it returns |
|---|---|
| `get_station_latest(city)` | Newest runway-sensor temperature, latest METAR temperature, today's running high and when it was set, yesterday's high and current conditions. |
| `get_station_daily_high(city)` | Today's running daily high, when it peaked, and the settlement rules that apply at that station. |
| `get_raw_metar(city, limit?)` | Up to 24 recent METARs as published on aviationweather.gov, with the 0.1 °C T-group temperature and raw text. |
| `get_station_window(city, limit?)` | Rolling minute-by-minute runway-sensor temperatures (up to 120 readings, per runway end plus the mean). |
| `get_latest_all_stations()` | Latest runway, METAR and daily-high temperatures for every city in one call (free key or Pro). |
| `get_nws_climate(station)` | NWS Daily Climate Report (preliminary and final), Daily Summary Message, 6-hour and 24-hour groups and the latest METAR for US stations such as KNYC, KMDW and KDFW (free key or Pro). |

Each tool call is one API call. Without `POLYWEATHER_API_KEY`, every tool replies with how to get a free key and makes no request.

`city` accepts an ICAO code (`KLGA`, `EGLC`, `RJTT`) or a polyweather.today city slug.

## Setup

Requires Node.js 18 or newer.

### Claude Code

```bash
claude mcp add polyweather --env POLYWEATHER_API_KEY=pmw_live_your_key_here -- npx -y @polyweathertoday/mcp-server
```

Add `--scope user` to make it available in every project.

### Claude Desktop

Edit `claude_desktop_config.json` (Settings → Developer → Edit Config):

```json
{
  "mcpServers": {
    "polyweather": {
      "command": "npx",
      "args": ["-y", "@polyweathertoday/mcp-server"],
      "env": {
        "POLYWEATHER_API_KEY": "pmw_live_your_key_here"
      }
    }
  }
}
```

Restart Claude Desktop after you save the file.

### Cursor

Add this to `~/.cursor/mcp.json` (global) or `.cursor/mcp.json` (per project):

```json
{
  "mcpServers": {
    "polyweather": {
      "command": "npx",
      "args": ["-y", "@polyweathertoday/mcp-server"],
      "env": {
        "POLYWEATHER_API_KEY": "pmw_live_your_key_here"
      }
    }
  }
}
```

> Keep your key out of version control. If you use a per-project `.cursor/mcp.json`, add it to `.gitignore`, or use the global file instead.

## Example prompts

- "Check KLGA current METAR T-group temperature via PolyWeather"
- "What's the running daily high at KORD so far today, and when was it set?"
- "Show the last 30 minutes of runway temperatures at EGLC. Is it still rising?"
- "Give me the last 6 raw METARs for RJTT and decode the T-groups."
- "Compare today's NWS preliminary climate report high for KMDW with the METAR 6-hour max."
- "Which PolyWeather cities have the highest temperatures right now?"

## Built-in guardrails

- **No secrets in code.** The key is read only from the `POLYWEATHER_API_KEY` environment variable and sent only as `Authorization: Bearer …` to `https://www.polyweather.today/api/open/v1`. The server refuses redirects, so the key can never be forwarded to another host, and it never appears in tool output or logs.
- **Loop protection.** Identical calls (same tool and same parameters) within 5 seconds share one upstream request. After an HTTP 429, the server makes no requests until `Retry-After` has passed. PolyWeather data updates about once a minute, so faster polling gains nothing.
- **Actionable errors.** A missing key and responses 401, 402 (including "free calls used"), 403 (IP allowlist and plan errors) and 429 become plain-language messages that link to https://www.polyweather.today/developers.
- **Identifiable traffic.** Every request sends `User-Agent: polyweather-mcp/<version>` (e.g. `polyweather-mcp/1.0.2`).

## Development

```bash
npm install
npm run build   # tsc → dist/
npm test        # build + offline smoke test (fetch is stubbed; no network)
```

Try it with the MCP Inspector:

```bash
npx @modelcontextprotocol/inspector node dist/index.js
```

## MCP Registry

Registry name: `today.polyweather/mcp-server` on the [official MCP Registry](https://registry.modelcontextprotocol.io). The metadata is in [`server.json`](server.json).

## Related

- [polymarket-weather-bot-starter](https://github.com/polyweathertoday/polymarket-weather-bot-starter): a Python starter that pairs the PolyWeather API with Polymarket's `py-clob-client`. The same free key works there.
- API reference: https://www.polyweather.today/docs · OpenAPI: https://www.polyweather.today/openapi.json

## License

[MIT](LICENSE)
