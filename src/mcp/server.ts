import { BRAND_NAME, HOMEPAGE, ONE_LINE } from "../brand";
import { serverIcons } from "./icons";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getUiCapability } from "@modelcontextprotocol/ext-apps/server";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { DataMode } from "../api/schema";
import { MCP_TOOLS } from "./tools";
import { z } from "zod";
import { cardAnswer, flagAnswer, hasCard, rateAnswer, sessionsAnswer, toolAnswer } from "./answer";
import { OPEN_APP_TOOL, ANSWER_SESSIONS_TOOL, CARD_MIME, CARD_RESOURCE_META, CARD_TOOL_META, CARD_URI, CARD_VIEW_TOOL, FLAG_LINE_TOOL, RATE_PAIR_TOOL, cardHtml } from "./card";
import { MCP_PROMPTS, promptArgs } from "./prompts";
import { openApp } from "./open-app";
import { repoRoot } from "../core/paths";
import { SERVER_INSTRUCTIONS, SKILL_URI, skillText } from "./instructions";

/** The MCP server with its tools, prompts and card, not yet connected. */
export function buildMcp(mode: DataMode, version: string, root?: string): McpServer {
  const server = new McpServer({ name: "rerunix", title: BRAND_NAME, version, description: ONE_LINE, websiteUrl: HOMEPAGE, icons: serverIcons() }, { instructions: SERVER_INSTRUCTIONS });
  // The card the host draws under a tool answer. It loads nothing from the network.
  server.registerResource("Rerunix card", CARD_URI, { mimeType: CARD_MIME, description: "The card Rerunix shows under its answers." }, async () => ({
    contents: [{ uri: CARD_URI, mimeType: CARD_MIME, text: cardHtml(), _meta: CARD_RESOURCE_META }],
  }));
  // The Rerunix skill, for a client that has the connector but not the skill.
  server.registerResource("Rerunix skill", SKILL_URI, { mimeType: "text/markdown", description: "When to use Rerunix, which tool answers what, and what it never does." }, async () => ({
    contents: [{ uri: SKILL_URI, mimeType: "text/markdown", text: skillText() ?? "The Rerunix skill is not in this install." }],
  }));
  // Whether the host said, when it connected, that it draws cards of the Rerunix card's type.
  const drawsCards = () => !!getUiCapability(server.server.getClientCapabilities())?.mimeTypes?.includes(CARD_MIME);
  for (const t of MCP_TOOLS) {
    const meta = hasCard(t.name) ? { _meta: CARD_TOOL_META } : {};
    // A refusal or an error is marked as one, so the client can tell it from a result. The text still says why.
    server.registerTool(t.name, { description: t.description, inputSchema: t.input, ...meta }, async (args: Record<string, unknown>) => toolAnswer(t.name, args ?? {}, mode, root, drawsCards()));
  }
  // The card's own buttons open other views through this tool. The host keeps it from Claude.
  server.registerTool(
    CARD_VIEW_TOOL,
    {
      description: "Opens another view in the Rerunix card. Only the card calls this.",
      inputSchema: { view: z.enum(["start", "jobs", "job", "rate"]).describe("The view to open: the first card, all jobs, one job, or a job's pairs to rate"), id: z.string().optional().describe("The job id, for the job and rate views") },
      _meta: { ui: { visibility: ["app"] } },
    },
    async (a: { view: "start" | "jobs" | "job" | "rate"; id?: string }) => cardAnswer(a.view, a.id, mode, root),
  );
  // The card's "Flag this line" button. It writes one record: the skill, the line and the time.
  server.registerTool(
    FLAG_LINE_TOOL,
    {
      description: "Flags one line of a skill from the Rerunix card, so the app shows it. Only the card calls this.",
      inputSchema: { skill: z.string().describe("The skill id"), line: z.string().describe("The line id, as the card shows it") },
      _meta: { ui: { visibility: ["app"] } },
    },
    async (a: { skill: string; line: string }) => flagAnswer(a.skill, a.line, mode, root),
  );
  // The card's rating buttons. The host keeps this tool from Claude, so only the person rates.
  server.registerTool(
    RATE_PAIR_TOOL,
    {
      description: "Saves the person's one rating for a pair from the Rerunix card: Side A better, Side B better, or about the same. Only the card calls this.",
      inputSchema: {
        job: z.string().describe("The job id"),
        pair: z.string().describe("The pair id, as the card shows it"),
        side: z.enum(["A", "B", "same"]).describe("The side the person chose, or same"),
      },
      _meta: { ui: { visibility: ["app"] } },
    },
    async (a: { job: string; pair: string; side: "A" | "B" | "same" }) => rateAnswer(a.job, a.pair, a.side, mode, root),
  );
  // The card's Allow and Don't allow buttons. The host keeps this tool from Claude, so only the person allows reading sessions.
  server.registerTool(
    ANSWER_SESSIONS_TOOL,
    {
      description: "Saves the person's answer to reading past sessions, from the Allow or Don't allow button on the Rerunix card. Only the card calls this.",
      inputSchema: {
        allowed: z.boolean().describe("True when the person pressed Allow, false for Don't allow"),
        view: z.enum(["start", "status"]).describe("The card view to show again after the answer"),
      },
      _meta: { ui: { visibility: ["app"] } },
    },
    async (a: { allowed: boolean; view: "start" | "status" }) => sessionsAnswer(a.allowed, a.view, mode, root),
  );
  // The card's Open in the app button. It starts the app on this machine only when the person presses it.
  server.registerTool(
    OPEN_APP_TOOL,
    {
      description: "Opens a page of the Rerunix app, starting the app on this machine if it is not running. Only the card calls this, when the person presses Open in the app.",
      inputSchema: { path: z.string().describe("The app page, such as /jobs/write-docs") },
      _meta: { ui: { visibility: ["app"] } },
    },
    async (a: { path: string }) => {
      const r = await openApp(root ?? repoRoot(), a.path);
      const text = "url" in r ? `Opened ${r.url}` : r.error;
      return { content: [{ type: "text" as const, text }], structuredContent: r };
    },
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
