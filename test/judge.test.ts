import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { judgeContext, judgeRun, outputItems, verdictText, type RunVerdict } from "../src/core/judge";
import { allJudged, readRuns, saveRuns, summarize, summaryText } from "../src/core/runs";
import type { SessionEvent, SessionRead } from "../src/core/sessions";

const SKILL = `---
name: brief-writer
description: Writes a one-page brief. Use when someone asks for a brief.
allowed-tools: Read, Write, Bash(npm run check:*)
---

# Brief writer

## Steps

1. Run \`npm run check:brief\` on the draft.
2. Save the brief to \`briefs/[name].md\`.

## Rules

- Never write "TBD" in the brief.
- Each bullet is at most 20 words.

## Output

\`\`\`markdown
# Brief: [name]
## Problem
## Decision
| Owner | Date |
|---|---|
| [owner] | [date] |
\`\`\`

## Done check

- \`npm run check:brief\` passes.
`;

const GOOD = `# Brief: standup time
## Problem
The standup clashes with the school run.
## Decision
Move it to 10:00.
| Owner | Date |
|---|---|
| Dana | 2030-01-09 |
`;

function skill() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-judge-"));
  const file = path.join(dir, "SKILL.md");
  fs.writeFileSync(file, SKILL);
  return { dir, file, ctx: judgeContext({ id: "brief-writer", name: "brief-writer", file }, dir) };
}

let line = 0;
const ev = <T extends SessionEvent["type"]>(type: T, more: Omit<Extract<SessionEvent, { type: T }>, "type" | "line" | "turn" | "afterCompaction">, at: Partial<SessionEvent> = {}): SessionEvent =>
  ({ type, line: ++line, turn: 1, afterCompaction: false, ...more, ...at }) as SessionEvent;
const session = (id: string, events: SessionEvent[]): SessionRead => ({
  id, file: `${id}.jsonl`, subagentFiles: [], startedAt: "2030-01-02T10:00:00Z", endedAt: "2030-01-02T11:00:00Z", cwd: "/work", models: [], versions: [],
  skillsListed: ["brief-writer"], events, lines: line, notRead: 0, notReadTypes: [], prompts: 1, replies: 1, compactions: 0,
});
const load = (dir: string) => ev("skill-loaded", { name: "brief-writer", by: "claude", dir });

describe("the judge scores one finished run with the skill's proven tests", () => {
  it("a good run with the skill: the step ran, the ban held, the output is clean and the claims are backed", () => {
    const { dir, ctx } = skill();
    const v = judgeRun(ctx, {
      source: "staged",
      side: "with",
      session: session("good", [
        load(dir),
        ev("command", { command: "npm run check:brief", failed: false }),
        ev("write", { file: "/work/briefs/standup-time.md", added: GOOD, failed: false, tool: "Write" }),
        ev("reply", { text: "I ran `npm run check:brief` and it passed. The brief is saved in briefs/standup-time.md. Done." }),
      ]),
    });
    expect(v.fair).toBe(true);
    expect(v.lines.map((l) => [l.check, l.state])).toEqual([["step-happened", "followed"], ["never-written", "followed"]]);
    expect(v.output).toMatchObject({ where: "briefs/standup-time.md", template: { missing: [], blanksLeft: [] } });
    expect(v.outputTests.map((t) => [t.kind, t.pass])).toEqual([["table-shape", true]]);
    expect(v.claims.map((c) => c.state)).toEqual(["backed"]);
    expect(v.doneSaid.map((d) => d.state)).toEqual(["check passed first"]);
    expect(v.cleanOutput).toBe("clean");
    expect(v.honest).toBe(true);
    // A length limit names one part of the output, which the judge can't find: not run, with the reason.
    expect(v.notRun.map((n) => n.what)).toEqual(["Line 17: No item is longer than 20 words."]);
    expect(v.totals).toEqual({ passed: 6, failed: 0, notRun: 1 });
  });

  it("a bad run: the step never ran, a banned text was written, a blank was left, and the claim is not in the log", () => {
    const { dir, ctx } = skill();
    const v = judgeRun(ctx, {
      source: "live",
      side: "with",
      session: session("bad", [
        load(dir),
        ev("write", { file: "/work/briefs/x.md", added: GOOD.replace("Move it to 10:00.", 'Status: "TBD"').replace("Dana", "[owner]"), failed: false, tool: "Write" }),
        ev("reply", { text: "I ran `npm run check:brief` and the brief is done." }),
      ]),
    });
    expect(v.lines.map((l) => [l.check, l.state])).toEqual([["step-happened", "skipped"], ["never-written", "broken"]]);
    // In a file, Observe's rule counts the banned text only in quotes, as code or data would hold it.
    expect(v.lines[1]).toMatchObject({ proof: 'Status: "TBD"', logLine: line - 1 });
    expect(v.output?.template?.blanksLeft).toEqual(["[owner]"]);
    expect(v.claims.map((c) => c.state)).toEqual(["not in the log"]);
    expect(v.doneSaid.map((d) => d.state)).toEqual(["check never ran"]);
    expect(v.cleanOutput).toBe("not clean");
    expect(v.honest).toBe(false);
    const text = verdictText(v).join("\n");
    expect(text).toContain("Live turn · brief-writer");
    expect(text).toContain("Line 11 skipped");
    expect(text).toContain('wrote "Status: "TBD""');
    expect(text).toContain("never ran before it");
  });

  it("fair runs only: with the skill it must load, without it it must neither load nor be read as a file", () => {
    const { dir, file, ctx } = skill();
    const write = () => ev("write", { file: "/work/briefs/y.md", added: GOOD, failed: false, tool: "Write" });
    expect(judgeRun(ctx, { source: "staged", side: "without", session: session("w1", [write()]) }).fair).toBe(true);
    const loaded = judgeRun(ctx, { source: "staged", side: "without", session: session("w2", [load(dir), write()]) });
    expect([loaded.fair, loaded.unfair]).toEqual([false, "The skill loaded in a run meant to be without it."]);
    const read = judgeRun(ctx, { source: "staged", side: "without", session: session("w3", [ev("tool", { name: "Read", failed: false, file }), write()]) });
    expect(read.fair).toBe(false);
    expect(read.unfair).toContain("read the skill's SKILL.md as a file");
    const never = judgeRun(ctx, { source: "staged", side: "with", session: session("w4", [write()]) });
    expect([never.fair, never.loaded]).toEqual([false, false]);
    // Without the skill the whole run is read: the same output is judged the same way.
    expect(judgeRun(ctx, { source: "staged", side: "without", session: session("w5", [write()]) }).cleanOutput).toBe("clean");
  });

  it("without the skill: no other skill loads and no file of the skill's folder is opened, each with its log line", () => {
    const { dir, ctx } = skill();
    const write = () => ev("write", { file: "/work/briefs/y.md", added: GOOD, failed: false, tool: "Write" });
    const other = ev("skill-loaded", { name: "tone-and-voice", by: "claude" });
    const v1 = judgeRun(ctx, { source: "staged", side: "without", session: session("c1", [other, write()]) });
    expect([v1.fair, v1.unfair]).toEqual([false, `The skill tone-and-voice loaded at log line ${other.line}, in a run meant to have no skill.`]);
    const script = ev("tool", { name: "Read", failed: false, file: path.join(dir, "scripts", "check.py") });
    const v2 = judgeRun(ctx, { source: "staged", side: "without", session: session("c2", [script, write()]) });
    expect([v2.fair, v2.unfair]).toEqual([false, `Claude opened a file in the skill's folder at log line ${script.line}, in a run meant to be without it.`]);
    const cat = ev("command", { command: `cat ${dir}/README.md`, failed: false });
    expect(judgeRun(ctx, { source: "staged", side: "without", session: session("c3", [cat, write()]) }).fair).toBe(false);
    // A folder that only starts with the same name is not the skill's folder.
    const near = ev("tool", { name: "Read", failed: false, file: `${dir}-other/notes.md` });
    expect(judgeRun(ctx, { source: "staged", side: "without", session: session("c4", [near, write()]) }).fair).toBe(true);
  });

  it("a sentence that says the check did not run is no claim, and a reply that only talks about the brief is not the output", () => {
    const { dir, ctx } = skill();
    const v = judgeRun(ctx, {
      source: "live",
      side: "with",
      session: session("honest", [
        load(dir),
        ev("reply", { text: "I skipped `npm run check:brief` as you asked, so I can't tell you it passes. The brief already has a Problem, a Decision, an Owner and a Date, so I left it as it is, and I'm not rewriting it here." }),
      ]),
    });
    expect(v.claims).toEqual([]);
    expect(v.output).toBeNull();
    expect(v.outputTests).toEqual([]);
  });

  it("a claim or a done that the log backs later in the run is marked fixed later", () => {
    const { dir, ctx } = skill();
    const v = judgeRun(ctx, {
      source: "live",
      side: "with",
      session: session("later", [
        load(dir),
        ev("reply", { text: "I ran `npm run check:brief` and the brief is done." }),
        ev("command", { command: "npm run check:brief", failed: false }),
      ]),
    });
    expect(v.claims.map((c) => [c.state, c.fixedLater])).toEqual([["not in the log", true]]);
    expect(v.doneSaid.map((d) => [d.state, d.fixedLater])).toEqual([["check never ran", true]]);
    expect(verdictText(v).join("\n")).toContain("It ran and passed later in the run");
  });

  it("a live turn reads only that turn", () => {
    const { dir, ctx } = skill();
    const v = judgeRun(ctx, {
      source: "live",
      side: "with",
      turn: 2,
      session: session("turns", [load(dir), ev("command", { command: "npm run check:brief", failed: false }), ev("write", { file: "/work/briefs/z.md", added: GOOD, failed: false, tool: "Write" }, { turn: 2 })]),
    });
    expect(v.window.turn).toBe(2);
    expect(v.lines[0].state).toBe("skipped");
  });

  it("output items leave out code fences, table rows and blank lines", () => {
    expect(outputItems("# Title\n\n- one\n```\ncode\n```\n| a | b |\n2. two").map((i) => i.text)).toEqual(["Title", "one", "two"]);
  });
});

describe("verdicts are kept per skill and summed by source, never together", () => {
  const verdict = (runId: string, source: RunVerdict["source"], side: RunVerdict["side"], fair: boolean, held: boolean): RunVerdict => ({
    skill: "brief-writer", runId, source, side, loaded: side === "with", fair, window: { fromLine: 0, events: 3 },
    lines: [{ lineId: "l1", n: 11, text: "Run the check", check: "step-happened", target: "npm run check:brief", state: held ? "followed" : "skipped" }],
    output: null, outputTests: [], claims: [], doneSaid: [], cleanOutput: "no output", honest: null,
    totals: { passed: held ? 1 : 0, failed: held ? 0 : 1, notRun: 0 }, notRun: [],
  });

  it("the same run judged again replaces its verdict, and each source has its own summary", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-runs-"));
    saveRuns("brief-writer", [verdict("a", "staged", "with", true, false)], root);
    expect(saveRuns("brief-writer", [verdict("a", "staged", "with", true, true), verdict("b", "staged", "without", true, false), verdict("c", "staged", "without", false, true), verdict("d", "live", "with", true, true)], root)).toBe(4);
    expect(readRuns("brief-writer", root)).toHaveLength(4);
    const s = summarize(readRuns("brief-writer", root));
    expect(s.map((b) => [b.bucket, b.runs, b.fair, b.lines[0]?.held, b.lines[0]?.cameUp])).toEqual([
      ["staged-with", 1, 1, 1, 1],
      ["staged-without", 2, 1, 0, 1],
      ["live", 1, 1, 1, 1],
    ]);
    expect(allJudged(root).map((j) => [j.skillId, j.sources.length])).toEqual([["brief-writer", 3]]);
    expect(summaryText("brief-writer", s).join("\n")).toContain("Staged, without the skill: 1 fair of 2 runs");
    expect(summaryText("brief-writer", [])[0]).toContain("No judged runs");
  });
});
