# @polyweathertoday/mcp-server

An [MCP](https://modelcontextprotocol.io) server that gives AI assistants (Claude Code, Claude Desktop, Cursor and others) access to [PolyWeather](https://www.polyweather.today) data. It covers airport METARs with 0.1 °C T-group temperatures, minute-level runway-sensor temperatures, running daily highs and NWS climate reports, which are the inputs that settle weather prediction markets.

It runs locally over stdio, has no dependencies beyond the MCP SDK and zod, and makes read-only `GET` requests to `www.polyweather.today` only.

## Two modes

| | Free (no key) | With `POLYWEATHER_API_KEY` |
|---|---|---|
| Tools | `get_station_public_weather` | `get_latest_all_stations`, `get_station_window`, `get_raw_metar`, `get_nws_climate` |
| Stations | One per call; free-tier stations only | Every supported station |
| Runway-sensor feed | Held back 10 minutes | Real time |
| Multi-city `/latest`, NWS climate | — | API Pro |

API keys are sold as plans at **https://www.polyweather.today/developers**. Each key is **bound to fixed IP addresses** (1 on Basic, up to 3 on Pro), so add the public IP of the machine that runs this server to the key's allowlist. `get_latest_all_stations` and `get_nws_climate` require **API Pro**.

### Tools

| Tool | Mode | What it returns |
|---|---|---|
| `get_station_public_weather(icao)` | free | Recent METARs (temperature and raw text), today's running high, yesterday's high, conditions, and the newest runway-sensor reading outside the 10-minute hold-back. For KNYC, KMDW and KDFW it returns the latest METAR and the 6-hour and 24-hour max/min groups. |
| `get_latest_all_stations()` | key (Pro) | Latest runway, METAR and daily-high temperatures for every city in one call. |
| `get_station_window(city, limit?)` | key | Rolling minute-by-minute runway-sensor temperatures (up to 120 readings, per runway end plus the mean). |
| `get_raw_metar(city, limit?)` | key | Up to 24 recent METARs as published on aviationweather.gov, with parsed temperature and raw text. |
| `get_nws_climate(station)` | key (Pro) | NWS Daily Climate Report (preliminary and final), Daily Summary Message, 6-hour and 24-hour groups and the latest METAR for US stations (KNYC, KMDW, KDFW and others). |

`city` accepts an ICAO code (`KLGA`, `EGLC`, `RJTT`) or a polyweather.today city slug.

## Setup

Requires Node.js 18 or newer.

### Claude Code

```bash
# Free public mode
claude mcp add polyweather -- npx -y @polyweathertoday/mcp-server

# With an API key
claude mcp add polyweather -e POLYWEATHER_API_KEY=pmw_live_your_key_here -- npx -y @polyweathertoday/mcp-server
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

Leave out the `env` block to use free public mode. Restart Claude Desktop after you save the file.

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

- "Check KNYC current METAR T-group temperature via PolyWeather"
- "What's the running daily high at KLGA so far today, and when was it set?"
- "Show the last 30 minutes of runway temperatures at EGLC. Is it still rising?"
- "Give me the last 6 raw METARs for RJTT and decode the T-groups."
- "Compare today's NWS preliminary climate report high for KMDW with the METAR 6-hour max."
- "Which PolyWeather cities have the highest temperatures right now?" (API Pro)

## Built-in guardrails

- **No secrets in code.** The key is read only from the `POLYWEATHER_API_KEY` environment variable and sent only as `Authorization: Bearer …` to `https://www.polyweather.today/api/open/v1`. The server refuses redirects, so the key can never be forwarded to another host, and it never appears in tool output or logs.
- **Loop protection.** Identical calls (same tool and same parameters) within 5 seconds share one upstream request. After an HTTP 429, the server makes no requests until `Retry-After` has passed. PolyWeather data updates about once a minute, so faster polling gains nothing.
- **Actionable errors.** Responses 401, 402, 403 (including IP-allowlist and plan errors) and 429 become plain-language messages that link to https://www.polyweather.today/developers.
- **Identifiable traffic.** Every request sends `User-Agent: polyweather-mcp/<version>` (e.g. `polyweather-mcp/1.0.1`).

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

- [polymarket-weather-bot-starter](https://github.com/polyweathertoday/polymarket-weather-bot-starter): a Python starter that pairs the PolyWeather API with Polymarket's `py-clob-client`.
- API reference: https://www.polyweather.today/docs · OpenAPI: https://www.polyweather.today/openapi.json

## License

[MIT](LICENSE)
