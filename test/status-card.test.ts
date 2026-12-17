import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { agentStatus, SESSIONS_REFUSED } from "../src/core/agent-status";
import { statusView } from "../src/mcp/card-views";
import { toolAnswer } from "../src/mcp/answer";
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
    expect(card.sections[0].rows.map((r) => [r.title, r.badge?.word])).toEqual([["Scan", "Scanned"], ["Past sessions", "Not allowed yet"]]);
    expect(a.content[1].text).toMatch(/^Rerunix in this repo: scanned\./);
  });

  it("says what is missing in words for the person, never the words meant for Claude", () => {
    const v = statusView(agentStatus(null, undefined), null);
    expect(v.sections[0].rows[0]).toMatchObject({ badge: { tone: "warning", word: "Not scanned" }, sub: "Nothing is scanned yet. Run npx rerunix scan in the repo." });
    expect(v.verdict).toEqual({ tone: "warning", text: "Not ready yet. Scan the repo first." });
    expect(v.text).not.toMatch(/the person|get_real_use|Ask the/);
  });

  it("a person who said no to sessions sees it off, not a nudge", () => {
    const st = agentStatus({ scannedAt: "2026-12-17T09:00:00Z", skills: [1, 2], jobs: [1] }, false);
    expect(st.next).toContain(SESSIONS_REFUSED);
    const v = statusView(st, "http://localhost:6060");
    expect(v.sections[0].rows[0]).toMatchObject({ sub: "Scanned on 17 Dec · 2 skills · 1 job", open: { view: "jobs", label: "Jobs" } });
    expect(v.sections[0].rows[1].badge).toEqual({ tone: "neutral", word: "Off" });
    expect(v.appUrl).toBe("http://localhost:6060/");
  });

  it("sample data says so on the card", () => {
    const v = statusView(agentStatus(null, true, true), null);
    expect(v.meta).toBe("From sample data, not your repo");
    expect(v.sections[0].rows[0].badge).toEqual({ tone: "info", word: "Sample data" });
    expect(v.sections[0].rows[1].badge?.word).toBe("Allowed");
  });

  it("stays small: two rows and no more than one action", () => {
    const v = statusView(agentStatus({ scannedAt: "2026-12-17T09:00:00Z", skills: [], jobs: [] }, true), "http://localhost:6060");
    expect(v.sections.flatMap((s) => s.rows)).toHaveLength(2);
    expect(v.sections[0].rows[0].open).toBeUndefined();
  });
});
