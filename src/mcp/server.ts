import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { DataMode } from "../api/schema";
import { MCP_TOOLS, callTool } from "./tools";

/** Starts the stdio MCP server. Nothing is printed to stdout except protocol messages. */
export async function startMcp(mode: DataMode, version: string): Promise<void> {
  const server = new McpServer({ name: "rerunix", version });
  for (const t of MCP_TOOLS) {
    server.registerTool(t.name, { description: t.description, inputSchema: t.input }, async (args: Record<string, unknown>) => ({
      content: [{ type: "text" as const, text: JSON.stringify(callTool(t.name, args ?? {}, mode), null, 2) }],
    }));
  }
  await server.connect(new StdioServerTransport());
}
