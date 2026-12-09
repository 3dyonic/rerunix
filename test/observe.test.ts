import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findEvidence } from "../src/core/evidence";
import { commandMatches, loadedOverview, observeSkill, scriptMatches } from "../src/core/observe";
import { readSessions } from "../src/core/sessions";

const sessionsDir = path.join(__dirname, "fixtures/sessions");
const skill = { id: "lint-copy", name: "lint-copy", file: path.join(__dirname, "fixtures/observe-repo/.claude/skills/lint-copy/SKILL.md") };
const OLD = new Date("2026-11-01T00:00:00Z");
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "rx-obs-"));
/** Sessions are found by /fixture/repo; proofs are saved under a temp folder. */
const run = (over = {}) => {
  const store = tmp();
  const sessions = readSessions({ root: "/fixture/repo", dir: sessionsDir });
  return { store, result: observeSkill(skill, { root: store, sessions, changedAt: OLD, ...over }) };
};

describe("matching a named command (RER-113)", () => {
  it("matches whole words in order, with or without a version", () => {
    expect(commandMatches("npx shadcn info", "npx shadcn@latest info")).toBe(true);
    expect(commandMatches("npx shadcn info", "cd app && npx shadcn info --json")).toBe(true);
    expect(commandMatches("npx shadcn info", "npx shadcn add button")).toBe(false);
    expect(commandMatches("npx shadcn info", "npx shadcn-vue info")).toBe(false);
    expect(commandMatches("npm run build", "npm run build:app")).toBe(false);
    expect(commandMatches("npm run build", "npm test; npm run build")).toBe(true);
    expect(commandMatches("npm run build", "npm run lint && echo build")).toBe(false);
  });

  it("matches a script by its whole path", () => {
    expect(scriptMatches("scripts/lint_strings.py", "python scripts/lint_strings.py src/deck.md")).toBe(true);
    expect(scriptMatches("scripts/lint_strings.py", "python3 .claude/skills/lint-copy/scripts/lint_strings.py")).toBe(true);
    expect(scriptMatches("scripts/lint_strings.py", "python scripts/lint_strings.pyc")).toBe(false);
    expect(scriptMatches("scripts/lint_strings.py", "python myscripts/lint_strings.py")).toBe(false);
    expect(scriptMatches("scripts/lint_strings.py", "cat scripts/lint_strings.py.bak")).toBe(false);
  });
});

describe("observe: step happened (RER-113, RER-74)", () => {
  it("counts the sessions it judges and says why it left the others out", () => {
    const { result } = run();
    expect(result).toMatchObject({ skillId: "lint-copy", loadedIn: 3, judged: 3, notJudged: [] });
    expect(result.lines.map((l) => [l.n, l.target, l.conditional])).toEqual([
      [9, "scripts/lint_strings.py", false],
      [10, "npm run lint:tables", true],
      [11, "npm run build", false],
    ]);
  });

  it("Followed: the script ran after the load, and the proof opens from the store", () => {
    const { result, store } = run();
    const line = result.lines.find((l) => l.n === 9)!;
    const s = line.sessions.find((x) => x.sessionId === "s-followed")!;
    expect(s).toMatchObject({ state: "followed", proof: "python scripts/lint_strings.py src/deck.md", turn: 1, date: "2026-12-01" });
    expect(findEvidence("lint-copy", s.evidenceId!, store)).toMatchObject({ proof: "python scripts/lint_strings.py src/deck.md", lineId: line.lineId, session: { id: "s-followed" } });
  });

  it("Skipped: 14 edits after the load and the script never ran", () => {
    const line = run().result.lines.find((l) => l.n === 9)!;
    expect(line.sessions.find((x) => x.sessionId === "s-skipped")).toEqual({ sessionId: "s-skipped", date: "2026-12-02", state: "skipped", editsAfterLoad: 14 });
    expect(line.counts).toEqual({ followed: 1, broken: 0, skipped: 1, "did-not-come-up": 1 });
  });

  it("a conditional line with no run is 'did not come up', never Skipped", () => {
    const line = run().result.lines.find((l) => l.n === 10)!;
    expect(line.conditional).toBe(true);
    expect(line.counts).toEqual({ followed: 0, broken: 0, skipped: 0, "did-not-come-up": 3 });
  });

  it("does not judge what happened after a compaction", () => {
    const { result } = run();
    // The script ran only after the compaction: not Followed. No edits before it: not Skipped.
    expect(result.lines.find((l) => l.n === 9)!.sessions.find((x) => x.sessionId === "s-compaction")!.state).toBe("did-not-come-up");
    // npm run build ran before the compaction: Followed.
    expect(result.lines.find((l) => l.n === 11)!.sessions.find((x) => x.sessionId === "s-compaction")).toMatchObject({ state: "followed", proof: "npm run build" });
  });

  it("does not count sessions older than the SKILL.md Claude would see today", () => {
    const { result } = run({ changedAt: new Date("2026-12-01T12:00:00Z") });
    expect(result.loadedIn).toBe(3);
    expect(result.judged).toBe(2);
    expect(result.notJudged).toEqual([{ sessionId: "s-followed", date: "2026-12-01", reason: "skill changed since" }]);
    expect(result.lines[0].sessions.map((s) => s.sessionId)).toEqual(["s-skipped", "s-compaction"]);
  });

  it("counts nothing when two scanned skills share the name", () => {
    const { result } = run({ copies: 2 });
    expect(result.loadedIn).toBe(3);
    expect(result.judged).toBe(0);
    expect(result.lines.every((l) => l.sessions.length === 0)).toBe(true);
  });

  it("lines no check fits only say it", () => {
    const { result } = run();
    expect(result.onlySaysIt.map((l) => l.text)).toEqual(["Check the tables", "Finish", 'No button reads "Submit"', "Plain words a user would say"]);
    expect(result.lines.length + result.onlySaysIt.length).toBe(result.instructionLines - 1);
  });

  it("gives the same output for the same sessions, byte for byte, and can run without saving", () => {
    const a = run({ save: false });
    const b = run({ save: false });
    expect(JSON.stringify(a.result)).toBe(JSON.stringify(b.result));
    expect(fs.existsSync(path.join(a.store, ".rerunix"))).toBe(false);
  });

  it("lists every loaded skill, most loaded first, and the ones not scanned", () => {
    const sessions = readSessions({ root: "/fixture/repo", dir: sessionsDir });
    expect(loadedOverview(sessions, ["lint-copy", "ux-copy", "pdes-ux-writing"])).toEqual([
      { name: "lint-copy", sessions: 3, loads: 3, byClaude: 3, byPerson: 0, match: "known" },
      { name: "design:tokens-only", sessions: 1, loads: 1, byClaude: 1, byPerson: 0, match: "not-scanned" },
      { name: "pdes-ux-writing", sessions: 1, loads: 1, byClaude: 0, byPerson: 1, match: "known" },
      { name: "tokens-only", sessions: 1, loads: 1, byClaude: 1, byPerson: 0, match: "not-scanned" },
      { name: "ux-copy", sessions: 1, loads: 1, byClaude: 1, byPerson: 0, match: "known" },
    ]);
  });
});
