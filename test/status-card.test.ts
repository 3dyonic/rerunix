import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { agentStatus, SESSIONS_REFUSED } from "../src/core/agent-status";
import { statusView } from "../src/mcp/card-views";
import { toolAnswer } from "../src/mcp/answer";
import { cardHtml } from "../src/mcp/card";
import { SCAN_STEP, SESSIONS_STEP } from "../src/mcp/commands";
import { SERVER_INSTRUCTIONS } from "../src/mcp/instructions";
import { scan, writeScan } from "../src/core/scan";

function repo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-status-"));
  fs.cpSync(path.join(__dirname, "fixtures", "repo", ".claude"), path.join(root, ".claude"), { recursive: true });
  writeScan(scan(root), root);
  return root;
}

describe("the status card", () => {
  it("get_status keeps its JSON first and adds the card, so the first answer in a chat is a card", () => {
    const root = repo();
    const a = toolAnswer("get_status", {}, "real", root) as { content: { text: string }[]; structuredContent?: { card: { view: string; sections: { rows: { title: string; badge?: { word: string } }[] }[] } } };
    const json = JSON.parse(a.content[0].text).data;
    expect(json).toMatchObject({ scanned: true });
    const card = a.structuredContent!.card;
    expect(card.view).toBe("status");
    expect(card.sections[0].rows.map((r) => [r.title, r.badge?.word])).toEqual([["Your skills", "Read"], ["Past sessions", "Not allowed yet"]]);
    expect(a.content[1].text).toMatch(/^Your skills: read\./);
  });

  it("says what is missing in words for the person, never the words meant for Claude", () => {
    const v = statusView(agentStatus(null, undefined), null);
    expect(v.sections[0].rows[0]).toMatchObject({ badge: { tone: "warning", word: "Not read yet" }, scan: true });
    expect(v.verdict).toEqual({ tone: "warning", text: "Not ready yet. Press Read my skills, or ask Claude to." });
    expect(v.text).not.toMatch(/the person|get_real_use|Ask the/);
  });

  it("a person who said no to sessions sees it off, not a nudge", () => {
    const st = agentStatus({ scannedAt: "2026-12-17T09:00:00Z", skills: [1, 2], jobs: [1] }, false);
    expect(st.next).toContain(SESSIONS_REFUSED);
    const v = statusView(st, "http://localhost:6060");
    expect(v.sections[0].rows[0]).toMatchObject({ sub: "Read on 17 Dec · 2 skills · 1 job", open: { view: "jobs", label: "Jobs" } });
    expect(v.sections[0].rows[1].badge).toEqual({ tone: "neutral", word: "Off" });
    expect(v.appUrl).toBe("http://localhost:6060/");
  });

  it("sample data says so on the card", () => {
    const v = statusView(agentStatus(null, true, true), null);
    expect(v.meta).toBe("From sample data, not your own skills");
    expect(v.sections[0].rows[0].badge).toEqual({ tone: "info", word: "Sample data" });
    expect(v.sections[0].rows[1].badge?.word).toBe("Allowed");
  });

  it("stays small: two rows and no more than one action", () => {
    const v = statusView(agentStatus({ scannedAt: "2026-12-17T09:00:00Z", skills: [], jobs: [] }, true), "http://localhost:6060");
    expect(v.sections.flatMap((s) => s.rows)).toHaveLength(2);
    expect(v.sections[0].rows[0].open).toBeUndefined();
  });

  it("never sends the person to a terminal: Read my skills and Allow are buttons on the card", () => {
    const v = statusView(agentStatus({ scannedAt: "2026-12-17T09:00:00Z", skills: [1], jobs: [1] }, undefined), null);
    const row = v.sections[0].rows[1];
    expect(row).toMatchObject({ allow: true, badge: { word: "Not allowed yet" } });
    expect(v.text).not.toMatch(/npx|terminal/);
    expect(cardHtml()).toContain('"answer_sessions"');
    expect(cardHtml()).toContain("Read my skills");
  });

  it("get_status tells Claude to scan itself, and that only the person allows sessions, on the card", () => {
    const a = toolAnswer("get_status", {}, "real", repo()) as { content: { text: string }[] };
    expect(JSON.parse(a.content[0].text).data.next).toEqual([SESSIONS_STEP]);
    const none = toolAnswer("get_status", {}, "real", fs.mkdtempSync(path.join(os.tmpdir(), "rx-none-"))) as { content: { text: string }[] };
    expect(JSON.parse(none.content[0].text).data.next).toContain(SCAN_STEP);
  });

  it("the server and the skill both tell Claude to run steps itself, never sending the person to a terminal", () => {
    const rule = /never send the person to a terminal/i;
    expect(SERVER_INSTRUCTIONS).toMatch(rule);
    expect(fs.readFileSync(path.join(__dirname, "..", "skills", "rerunix", "SKILL.md"), "utf8")).toMatch(rule);
  });
});
