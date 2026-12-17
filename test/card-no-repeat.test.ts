import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CARD_MIME } from "../src/mcp/card";
import { CARD_SHOWN, toolAnswer } from "../src/mcp/answer";
import { SERVER_INSTRUCTIONS } from "../src/mcp/instructions";
import { buildMcp } from "../src/mcp/server";
import { scan, writeScan } from "../src/core/scan";

// A host that draws the card shows the answer once: Claude gets a short note in place of the card's words.
// A host that draws no card keeps the plain words, as it has nothing else to show.
function repo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-norepeat-"));
  fs.cpSync(path.join(__dirname, "fixtures", "repo", ".claude"), path.join(root, ".claude"), { recursive: true });
  writeScan(scan(root), root);
  return root;
}

async function listJobs(root: string, capabilities: Record<string, unknown>) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "host", version: "1" }, { capabilities });
  await Promise.all([buildMcp("real", "test", root).connect(a), client.connect(b)]);
  const r = (await client.callTool({ name: "list_jobs", arguments: {} })) as { content: { text: string }[]; structuredContent?: { card: { meta: string } } };
  await client.close();
  return r;
}

describe("the answer under a card", () => {
  it("in place of the card's words, a host that draws cards gets the note and the card's one line", () => {
    const root = repo();
    const drawn = toolAnswer("list_jobs", {}, "real", root, true) as { content: { text: string }[]; structuredContent: { card: { meta: string; text: string } } };
    expect(JSON.parse(drawn.content[0].text).data.jobs.length).toBeGreaterThan(0);
    expect(drawn.content[1].text).toBe(`${CARD_SHOWN} The card says: ${drawn.structuredContent.card.meta}.`);
    expect(drawn.content[1].text).not.toContain(drawn.structuredContent.card.text);
    const plain = toolAnswer("list_jobs", {}, "real", root) as { content: { text: string }[]; structuredContent: { card: { text: string } } };
    expect(plain.content[1].text).toBe(plain.structuredContent.card.text);
  });

  it("a real client that says it draws the card's type gets the note; one that does not gets the plain words", async () => {
    const root = repo();
    const draws = await listJobs(root, { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: [CARD_MIME] } } });
    expect(draws.content[1].text.startsWith(CARD_SHOWN)).toBe(true);
    expect(draws.structuredContent?.card.meta).toMatch(/^\d+ jobs? · /);
    const other = await listJobs(root, { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/plain"] } } });
    expect(other.content[1].text).toMatch(/^\d+ jobs?, 0 with a best pick/);
    const none = await listJobs(root, {});
    expect(none.content[1].text).toMatch(/^\d+ jobs?, 0 with a best pick/);
  });

  it("the instructions and the skill both say not to repeat a card", () => {
    const rule = "When a Rerunix card shows an answer, the person already sees it. Do not repeat the card's rows as text or a table; say only what the card does not show.";
    expect(SERVER_INSTRUCTIONS).toContain(rule);
    expect(fs.readFileSync(path.resolve(__dirname, "../skills/rerunix/SKILL.md"), "utf8")).toContain(rule);
  });
});
