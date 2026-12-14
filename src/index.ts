#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { DEVELOPERS_URL, VERSION } from "./config.js";
import { registerProTools, registerPublicTools } from "./tools.js";

// The only credential, read from the environment and nowhere else.
const apiKey = process.env.POLYWEATHER_API_KEY?.trim() || undefined;

const server = new McpServer(
  { name: "polyweather", version: VERSION },
  {
    instructions: apiKey
      ? "PolyWeather API tools: airport runway-sensor and METAR temperatures, daily highs and NWS climate data for weather prediction markets. Data updates about once a minute; do not poll faster."
      : `PolyWeather free public view: one station per call, runway-sensor data held back 10 minutes. Set POLYWEATHER_API_KEY (from ${DEVELOPERS_URL}) for real-time and multi-station tools.`,
  },
);

if (apiKey) registerProTools(server, apiKey);
else registerPublicTools(server);

const transport = new StdioServerTransport();
await server.connect(transport);
// stdout carries the MCP protocol; diagnostics go to stderr only, and never include the key.
console.error(`polyweather-mcp ${VERSION} running on stdio (${apiKey ? "API key mode" : "free public mode"})`);
