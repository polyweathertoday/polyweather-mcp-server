#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { DEVELOPERS_URL, VERSION } from "./config.js";
import { registerTools } from "./tools.js";

// The only credential, read from the environment and nowhere else. Every tool
// is listed either way; without a key each call explains how to get one.
const apiKey = process.env.POLYWEATHER_API_KEY?.trim() || undefined;

const server = new McpServer(
  { name: "polyweather", version: VERSION },
  {
    instructions:
      "PolyWeather API tools: airport runway-sensor and METAR temperatures, daily highs and NWS climate data for weather prediction markets. Data updates about once a minute; do not poll faster." +
      (apiKey ? "" : ` POLYWEATHER_API_KEY is not set: every tool will ask the user to get a free key (100 real-time calls) at ${DEVELOPERS_URL}.`),
  },
);

registerTools(server, apiKey);

const transport = new StdioServerTransport();
await server.connect(transport);
// stdout carries the MCP protocol; diagnostics go to stderr only, and never include the key.
console.error(`polyweather-mcp ${VERSION} running on stdio (${apiKey ? "API key set" : "no API key: tools will explain how to get one"})`);
