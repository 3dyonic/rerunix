import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { DataMode } from "../api/schema";
import { MCP_TOOLS } from "./tools";
import { z } from "zod";
import { cardAnswer, flagAnswer, hasCard, toolAnswer } from "./answer";
import { CARD_MIME, CARD_RESOURCE_META, CARD_TOOL_META, CARD_URI, CARD_VIEW_TOOL, FLAG_LINE_TOOL, cardHtml } from "./card";
import { MCP_PROMPTS, promptArgs } from "./prompts";

/** The MCP server with its tools, prompts and card, not yet connected. */
export function buildMcp(mode: DataMode, version: string, root?: string): McpServer {
  const server = new McpServer({ name: "rerunix", version });
  // The card the host draws under a tool answer. It loads nothing from the network.
  server.registerResource("Rerunix card", CARD_URI, { mimeType: CARD_MIME, description: "The card Rerunix shows under its answers." }, async () => ({
    contents: [{ uri: CARD_URI, mimeType: CARD_MIME, text: cardHtml(), _meta: CARD_RESOURCE_META }],
  }));
  for (const t of MCP_TOOLS) {
    const meta = hasCard(t.name) ? { _meta: CARD_TOOL_META } : {};
    // A refusal or an error is marked as one, so the client can tell it from a result. The text still says why.
    server.registerTool(t.name, { description: t.description, inputSchema: t.input, ...meta }, async (args: Record<string, unknown>) => toolAnswer(t.name, args ?? {}, mode, root));
  }
  // The card's own buttons open other views through this tool. The host keeps it from Claude.
  server.registerTool(
    CARD_VIEW_TOOL,
    {
      description: "Opens another view in the Rerunix card. Only the card calls this.",
      inputSchema: { view: z.enum(["jobs", "job"]), id: z.string().optional() },
      _meta: { ui: { visibility: ["app"] } },
    },
    async (a: { view: "jobs" | "job"; id?: string }) => cardAnswer(a.view, a.id, mode, root),
  );
  // The card's "Flag this line" button. It writes one record: the skill, the line and the time.
  server.registerTool(
    FLAG_LINE_TOOL,
    {
      description: "Flags one line of a skill from the Rerunix card, so the app shows it. Only the card calls this.",
      inputSchema: { skill: z.string(), line: z.string() },
      _meta: { ui: { visibility: ["app"] } },
    },
    async (a: { skill: string; line: string }) => flagAnswer(a.skill, a.line, mode, root),
  );
  for (const p of MCP_PROMPTS) {
    const args = promptArgs(p);
    server.registerPrompt(p.name, { title: p.title, description: p.description, ...(args ? { argsSchema: args } : {}) }, (a: Record<string, string | undefined>) => ({
      messages: [{ role: "user" as const, content: { type: "text" as const, text: p.text(a ?? {}) } }],
    }));
  }
  return server;
}

/** Starts the stdio MCP server. Nothing is printed to stdout except protocol messages. */
export async function startMcp(mode: DataMode, version: string): Promise<void> {
  await buildMcp(mode, version).connect(new StdioServerTransport());
}
