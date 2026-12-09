import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { anatomyOfFile, writeAnatomy } from "../src/core/anatomy";
import { answerSessionLogs } from "../src/core/config";
import { evidenceDir, findEvidence, forgetEvidence, PROOF_MAX, proofLine, readEvidence, saveEvidence, type NewEvidence } from "../src/core/evidence";
import { scan, writeScan } from "../src/core/scan";
import { readSessions } from "../src/core/sessions";

const SECRET = "ZEBRA-SECRET-7731";
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "rx-ev-"));
const item = (over: Partial<NewEvidence> = {}): NewEvidence => ({
  skillId: "lint-copy",
  lineId: "l8-1",
  lineHash: "abcdef012345",
  kind: "command",
  proof: "python scripts/lint_strings.py src/deck.md",
  session: { id: "s-followed", date: "2026-12-01T10:00:05.000Z", turn: 1, logLine: 7 },
  ...over,
});

describe("evidence store (RER-112)", () => {
  it("keeps the proving line and where it came from, once", () => {
    const root = tmp();
    const [saved] = saveEvidence([item()], root);
    saveEvidence([item()], root);
    const read = readEvidence("lint-copy", root);
    expect(read).toEqual({ items: [saved], broken: 0 });
    expect(saved).toMatchObject({ proof: "python scripts/lint_strings.py src/deck.md", cut: false, session: { turn: 1, logLine: 7 } });
    expect(findEvidence("lint-copy", saved.id, root)).toEqual(saved);
    expect(fs.readdirSync(evidenceDir(root))).toEqual(["lint-copy.jsonl"]);
  });

  it("still opens the proof after the session log is deleted", () => {
    const root = tmp();
    const logs = tmp();
    fs.cpSync(path.join(__dirname, "fixtures/sessions"), logs, { recursive: true });
    const session = readSessions({ root: "/fixture/repo", dir: logs }).find((s) => s.id === "s-followed")!;
    const cmd = session.events.find((e) => e.type === "command")!;
    if (cmd.type !== "command") throw new Error("no command");
    const [saved] = saveEvidence([item({ proof: cmd.command, session: { id: session.id, date: session.startedAt, turn: cmd.turn, logLine: cmd.line } })], root);
    fs.rmSync(logs, { recursive: true });
    expect(readSessions({ root: "/fixture/repo", dir: logs })).toEqual([]);
    expect(findEvidence("lint-copy", saved.id, root)?.proof).toBe("python scripts/lint_strings.py src/deck.md");
  });

  it("keeps one line only, and never a prompt or a reply", () => {
    expect(proofLine("first line\nsecond line")).toEqual({ proof: "first line", cut: true });
    expect(proofLine("x".repeat(PROOF_MAX + 50)).proof).toHaveLength(PROOF_MAX + 1);
    const root = tmp();
    const sessions = readSessions({ root: "/fixture/repo", dir: path.join(__dirname, "fixtures/sessions") });
    const all: NewEvidence[] = [];
    for (const s of sessions) {
      for (const e of s.events) {
        const session = { id: s.id, date: s.startedAt, turn: e.turn, logLine: e.line, ...(e.agent ? { agent: e.agent } : {}) };
        if (e.type === "command") all.push(item({ proof: e.command, session }));
        if (e.type === "write") all.push(item({ kind: "written-line", proof: e.added, file: "src/x.tsx", session }));
      }
    }
    expect(saveEvidence(all, root).length).toBeGreaterThan(20);
    const stored = fs.readFileSync(path.join(evidenceDir(root), "lint-copy.jsonl"), "utf8");
    expect(stored).not.toContain(SECRET);
    expect(stored).not.toContain("filler");
  });

  it("skips a broken item and counts it", () => {
    const root = tmp();
    saveEvidence([item(), item({ proof: "npm test" })], root);
    const file = path.join(evidenceDir(root), "lint-copy.jsonl");
    fs.appendFileSync(file, '{"id":"nope"}\nnot json\n');
    const read = readEvidence("lint-copy", root);
    expect(read.items).toHaveLength(2);
    expect(read.broken).toBe(2);
  });

  it("forgets everything when asked", () => {
    const root = tmp();
    saveEvidence([item(), item({ skillId: "ux-copy" })], root);
    expect(forgetEvidence(root)).toBe(2);
    expect(fs.existsSync(evidenceDir(root))).toBe(false);
    expect(readEvidence("lint-copy", root)).toEqual({ items: [], broken: 0 });
    expect(forgetEvidence(root)).toBe(0);
  });

  it("leaves nothing new to commit in the person's repo", () => {
    const root = tmp();
    fs.cpSync(path.join(__dirname, "fixtures/repo"), root, { recursive: true });
    const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
    git("init", "-q");
    git("add", "-A");
    git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "start");
    writeScan(scan(root), root);
    answerSessionLogs(true, root);
    writeAnatomy(anatomyOfFile("pdes-ux-writing", path.join(root, ".claude/skills/pdes-ux-writing/SKILL.md")), root);
    saveEvidence([item()], root);
    expect(fs.existsSync(path.join(root, ".rerunix/evidence/lint-copy.jsonl"))).toBe(true);
    expect(git("status", "--porcelain")).toBe("");
  });
});
