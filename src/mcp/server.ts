import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { DataMode } from "../api/schema";
import { MCP_TOOLS, callTool } from "./tools";
import { MCP_PROMPTS, promptArgs } from "./prompts";

/** Starts the stdio MCP server. Nothing is printed to stdout except protocol messages. */
export async function startMcp(mode: DataMode, version: string): Promise<void> {
  const server = new McpServer({ name: "rerunix", version });
  for (const t of MCP_TOOLS) {
    server.registerTool(t.name, { description: t.description, inputSchema: t.input }, async (args: Record<string, unknown>) => ({
      content: [{ type: "text" as const, text: JSON.stringify(callTool(t.name, args ?? {}, mode), null, 2) }],
    }));
  }
  for (const p of MCP_PROMPTS) {
    const args = promptArgs(p);
    server.registerPrompt(p.name, { title: p.title, description: p.description, ...(args ? { argsSchema: args } : {}) }, (a: Record<string, string | undefined>) => ({
      messages: [{ role: "user" as const, content: { type: "text" as const, text: p.text(a ?? {}) } }],
    }));
  }
  await server.connect(new StdioServerTransport());
}
