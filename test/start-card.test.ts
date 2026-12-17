import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildMcp } from "../src/mcp/server";
import { toolAnswer, sessionsAnswer } from "../src/mcp/answer";
import { MCP_TOOLS } from "../src/mcp/tools";
import { JOURNEYS } from "../src/mcp/journeys";
import { cardHtml } from "../src/mcp/card";
import { sessionLogsAllowed } from "../src/core/config";

function repo(scanned = true) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-start-"));
  fs.cpSync(path.join(__dirname, "fixtures", "repo", ".claude"), path.join(root, ".claude"), { recursive: true });
  if (scanned) toolAnswer("read_skills", {}, "real", root);
  return root;
}

type Card = { view: string; title: string; sections: { title: string | null; rows: { title: string; ask?: string; allow?: boolean; scan?: boolean }[] }[] };
const card = (a: unknown) => (a as { structuredContent?: { card: Card } }).structuredContent!.card;

describe("the first answer", () => {
  it("get_started says what Rerunix is and gives every journey its tools in order", () => {
    const a = toolAnswer("get_started", {}, "real", repo()) as { content: { text: string }[] };
    const json = JSON.parse(a.content[0].text).data;
    expect(json.what).toMatch(/Rerunix shows whether Claude does it/);
    expect(json.journeys.map((j: { id: string }) => j.id)).toEqual(["pick", "check", "real-use", "prove", "watch"]);
    const names = new Set<string>(MCP_TOOLS.map((t) => t.name));
    for (const j of JOURNEYS) for (const t of j.tools) expect([j.id, t, names.has(t)]).toEqual([j.id, t, true]);
    expect(json.guide).toMatch(/never send the person to a terminal/);
  });

  it("the card has an Ask button for each journey, and the setup still missing", () => {
    const c = card(toolAnswer("get_started", {}, "real", repo()));
    expect(c.view).toBe("start");
    expect(c.sections.map((s) => s.title)).toEqual(["Your skills", "What you can ask"]);
    expect(c.sections[0].rows).toMatchObject([{ title: "Your skills", badge: { word: "Read" } }, { title: "Past sessions", allow: true }]);
    expect(c.sections[1].rows.every((r) => !!r.ask)).toBe(true);
    expect(cardHtml()).toContain("app.sendMessage");
  });

  it("Read my skills and read_skills read the skills, with no terminal", () => {
    const root = repo(false);
    expect(card(toolAnswer("get_started", {}, "real", root)).sections[0].rows[0]).toMatchObject({ title: "Your skills", scan: true });
    const a = toolAnswer("read_skills", {}, "real", root) as { content: { text: string }[] };
    expect(JSON.parse(a.content[0].text).data).toMatchObject({ read: true });
    expect(card(a).sections[0].rows.map((r) => r.title)).toEqual(["Your skills", "Past sessions"]);
  });
});

describe("allowing past sessions from the card", () => {
  it("Allow and Don't allow save the person's answer and show the card again", () => {
    const root = repo();
    expect(card(sessionsAnswer(true, "start", "real", root)).sections[0].rows.map((r) => r.title)).toEqual(["Your skills"]);
    expect(sessionLogsAllowed(root)).toBe(true);
    sessionsAnswer(false, "status", "real", root);
    expect(sessionLogsAllowed(root)).toBe(false);
  });

  it("only the card can call it: the host keeps it from Claude", async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await buildMcp("real", "0.0.0", repo()).connect(a);
    const client = new Client({ name: "test", version: "0" });
    await client.connect(b);
    const t = (await client.listTools()).tools.find((x) => x.name === "answer_sessions");
    expect(t?._meta).toMatchObject({ ui: { visibility: ["app"] } });
  });

  it("refuses on sample data", () => {
    expect(sessionsAnswer(true, "start", "sample", repo())).toMatchObject({ isError: true });
  });
});
