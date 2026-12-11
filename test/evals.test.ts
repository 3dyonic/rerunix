import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { anatomyOfFile } from "../src/core/anatomy";
import { execFileSync } from "node:child_process";
import { casesFor, EVAL_TESTED, evalCommand, exportVersionNote, filesUnder, gradersFor, importResult, importVersionNote, newerVersion, runCount, scaffoldScript, skillFiredPattern, toolsFor, writeSuite } from "../src/core/evals";
import type { RunVerdict } from "../src/core/judge";
import { makeTests } from "../src/core/line-tests";
import { lineAcross, sideBySide, sideBySideText } from "../src/core/runs";

const SKILL = `---
name: brief-writer
description: Writes a one-page brief. Use when someone says "write a brief".
---

# Brief writer

## Steps

1. Run \`python3 tools/check_brief.py briefs/[name].md\` on the draft.

## Rules

- Never write "TBD" in the brief.

## Output

\`\`\`markdown
| Owner | Date |
|---|---|
| [owner] | [date] |
\`\`\`
`;

function skill() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-evals-"));
  const dir = path.join(root, ".claude", "skills", "brief-writer");
  fs.mkdirSync(path.join(dir, "tools"), { recursive: true });
  fs.writeFileSync(path.join(dir, "tools", "check_brief.py"), "print('ok')\n");
  fs.writeFileSync(path.join(dir, "SKILL.md"), SKILL);
  const file = path.join(dir, "SKILL.md");
  return { root, file, pack: makeTests(anatomyOfFile("brief-writer", file), "brief-writer") };
}

describe("a plugin eval suite from the proven tests", () => {
  it("maps a step to a Bash call, a ban to a regex on the last message, and lists what no grader can express", () => {
    const { pack } = skill();
    const { graders, notExported } = gradersFor(pack.tests, "brief-writer");
    expect(graders.map((g) => [g.file, g.front.type])).toEqual([
      ["00-skill-fired.md", "tool_used"],
      ["01-line-10-step.md", "tool_used"],
      ["02-line-14-never.md", "regex"],
    ]);
    const step = new RegExp(String(graders[1].front.input_match));
    expect(step.test('{"command":"python3 tools/check_brief.py briefs/standup-time.md"}')).toBe(true);
    // The script is bundled with the skill, so, as in Observe, any run of it is the step. Another script is not.
    expect(step.test('{"command":"python3 tools/collect.py"}')).toBe(false);
    const ban = new RegExp(String(graders[2].front.pattern), String(graders[2].front.flags));
    expect([ban.test('Owner: "TBD"'), ban.test("TBDX")]).toEqual([true, false]);
    expect(graders[2].front).toMatchObject({ match: "not_contains", target: "last_message", arm: "both" });
    expect(new RegExp(skillFiredPattern("brief-writer")).test('{"skill": "kit:brief-writer"}')).toBe(true);
    expect(notExported.map((x) => x.n)).toEqual([18]);
  });

  it("cases come from the description's proven phrases and the person's prompts, never from Rerunix", () => {
    const { pack } = skill();
    const cases = casesFor(pack.fromDescription, ["Write a brief on the standup"]);
    expect(cases.map((c) => [c.name, c.from, c.kind])).toEqual([
      ["loads-d1", "description", "loads"],
      ["task-1", "person", "loads"],
    ]);
    expect(casesFor([], [])).toEqual([]);
    expect(casesFor([], [], ["Count the lines in a file"]).map((c) => [c.name, c.from, c.kind])).toEqual([["stays-out-task-1", "person", "stays-out"]]);
  });

  it("stages the files each run starts with: a script that holds them writes the same bytes into an empty folder", () => {
    const { root, file, pack } = skill();
    fs.mkdirSync(path.join(root, "tools", "deep"), { recursive: true });
    fs.writeFileSync(path.join(root, "tools", "collect.py"), "print('notes: \\'quoted\\' $HOME `x`')\n");
    fs.writeFileSync(path.join(root, "tools", "deep", "it's.bin"), Buffer.from([0, 1, 2, 255, 10]));
    fs.writeFileSync(path.join(root, "tools", "run.sh"), "echo hi\n", { mode: 0o755 });
    fs.mkdirSync(path.join(root, "tools", ".rerunix"));
    fs.writeFileSync(path.join(root, "tools", ".rerunix", "skip.json"), "{}");
    const files = filesUnder(["tools"], root);
    expect(files.map((f) => f.rel)).toEqual(["tools/collect.py", "tools/deep/it's.bin", "tools/run.sh"]);
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-run-"));
    fs.writeFileSync(path.join(empty, "fixture.sh"), scaffoldScript(files));
    execFileSync("bash", ["fixture.sh"], { cwd: empty });
    for (const f of files) expect(fs.readFileSync(path.join(empty, f.rel)).equals(fs.readFileSync(f.abs))).toBe(true);
    expect(fs.statSync(path.join(empty, "tools", "run.sh")).mode & 0o111).not.toBe(0);
    expect(fs.existsSync(path.join(empty, "tools", ".rerunix"))).toBe(false);
    // A path outside the repo or one that isn't there is refused, never guessed.
    expect(() => filesUnder(["../elsewhere"], root)).toThrow(/outside this repo/);
    expect(() => filesUnder(["notes"], root)).toThrow(/is not here/);
    // In the suite: case.yaml names the script, prompt.md stays, and the command asks plugin eval to run it.
    const tools = toolsFor(pack.tests, path.dirname(file));
    const plan = { tools, skillId: "brief-writer", name: "brief-writer", skillHash: "h", testPack: pack.hash, runs: 1, cases: casesFor([], ["Write a brief"]), graders: [], notExported: [], files: ["tools"] };
    const dir = writeSuite(file, plan, root);
    expect(fs.readFileSync(path.join(dir, "evals", "task-1", "case.yaml"), "utf8")).toBe('schema_version: "1.1"\nname: "task-1"\ncontext:\n  scaffold_script: fixture.sh\n');
    expect(fs.existsSync(path.join(dir, "evals", "task-1", "prompt.md"))).toBe(true);
    expect(evalCommand(dir, 1, [], root, true)).toContain("--trust-plugin --scaffold");
    expect(evalCommand(dir, 1, [], root)).not.toContain("--scaffold");
  });

  it("writes a plugin of its own with a copy of the skill, and prints a command that keeps the report local", () => {
    const { root, file, pack } = skill();
    const { graders, notExported } = gradersFor(pack.tests, "brief-writer");
    const tools = toolsFor(pack.tests, path.dirname(file));
    expect(tools.gated).toEqual(["Write", "Edit", "Bash(python3 tools/check_brief.py:*)"]);
    expect(tools.outside).toEqual([]);
    const plan = { tools, skillId: "brief-writer", name: "brief-writer", skillHash: "h", testPack: pack.hash, runs: 2, cases: casesFor([], ["Write a brief"]).concat([{ name: "stays-out-d2", prompt: "Fix the build", from: "description", kind: "stays-out" }]), graders, notExported };
    const dir = writeSuite(file, plan, root);
    expect(JSON.parse(fs.readFileSync(path.join(dir, ".claude-plugin", "plugin.json"), "utf8")).name).toBe("rerunix-eval-brief-writer");
    expect(fs.readFileSync(path.join(dir, "skills", "brief-writer", "SKILL.md"), "utf8")).toBe(SKILL);
    expect(fs.existsSync(path.join(dir, "skills", "brief-writer", "tools", "check_brief.py"))).toBe(true);
    expect(fs.readFileSync(path.join(dir, "evals", "task-1", "prompt.md"), "utf8")).toContain('runs: 2\nallowed_tools: ["Skill", "Read", "Glob", "Grep", "Write", "Edit", "Bash(python3 tools/check_brief.py:*)"]\n---\nWrite a brief\n');
    expect(fs.readdirSync(path.join(dir, "evals", "task-1", "graders"))).toHaveLength(3);
    expect(fs.readFileSync(path.join(dir, "evals", "stays-out-d2", "graders", "00-skill-stays-out.md"), "utf8")).toContain("min: 0\nmax: 0");
    expect(evalCommand(dir, 2, tools.gated, root)).toBe(
      'claude plugin eval .rerunix/evals/brief-writer --runs 2 --no-publish --keep-temp --trust-plugin --allow-tools "Write" "Edit" "Bash(python3 tools/check_brief.py:*)" --json .rerunix/evals/brief-writer/result.json',
    );
    expect(runCount(plan)).toBe(8);
  });
});

describe("import", () => {
  it("says why a run was not judged: plugin eval's own refusal, or a trace that is gone", () => {
    const { root, file } = skill();
    const result = path.join(root, "result.json");
    fs.writeFileSync(result, JSON.stringify({ cases: [{ name: "task-1", arms: { with: [{ tracePath: "", error: "the Bash sandbox cannot\n run here" }], without: [{ tracePath: path.join(root, "gone.jsonl") }] } }] }));
    const out = importResult(result, { id: "brief-writer", name: "brief-writer", file }, root);
    expect(out.verdicts).toEqual([]);
    expect(out.notRead.map((x) => [x.side, x.why])).toEqual([
      ["with", "Plugin eval did not run it: the Bash sandbox cannot run here"],
      ["without", "Its trace is gone. Run plugin eval with --keep-temp, and import before the temp folders are cleaned."],
    ]);
  });
});

describe("the Claude Code version plugin eval was tested on", () => {
  it("compares versions part by part, and a version with no number is never newer", () => {
    expect(newerVersion("2.1.300", "2.1.272")).toBe(true);
    expect(newerVersion("2.2.0", "2.1.272")).toBe(true);
    expect(newerVersion("2.1.272", "2.1.272")).toBe(false);
    expect(newerVersion("2.1.99", "2.1.272")).toBe(false);
    expect(newerVersion("unknown", "2.1.272")).toBe(false);
  });

  it("before an export, warns when the newest session here ran a newer Claude Code, and says how to check when unknown", () => {
    expect(exportVersionNote("2.9.0")).toMatch(/^Warning: your Claude Code \(2\.9\.0.*newer than 2\.1\.272/);
    expect(exportVersionNote(EVAL_TESTED.claudeCode)).not.toMatch(/Warning/);
    expect(exportVersionNote(null)).toMatch(/Check with: claude --version/);
  });

  it("on import, warns from the result itself: a newer Claude Code, an unstated one, or another result format", () => {
    expect(importVersionNote("2.1.272", 1)).toBeNull();
    expect(importVersionNote("2.3.1", 1)).toMatch(/Claude Code 2\.3\.1 ran it, newer than 2\.1\.272/);
    expect(importVersionNote(undefined, 1)).toMatch(/does not say which Claude Code ran it/);
    expect(importVersionNote("2.1.272", 2)).toMatch(/result format is 2, not 1/);
    const { root, file } = skill();
    const result = path.join(root, "result.json");
    fs.writeFileSync(result, JSON.stringify({ schemaVersion: 1, claudeVersion: "2.4.0", cases: [] }));
    expect(importResult(result, { id: "brief-writer", name: "brief-writer", file }, root).versionWarning).toMatch(/2\.4\.0/);
    fs.writeFileSync(result, JSON.stringify({ schemaVersion: 1, claudeVersion: "2.1.272", cases: [] }));
    expect(importResult(result, { id: "brief-writer", name: "brief-writer", file }, root)).not.toHaveProperty("versionWarning");
  });
});

describe("staged with the skill against without it", () => {
  const v = (side: RunVerdict["side"], states: [string, "followed" | "skipped"][], over: Partial<RunVerdict> = {}): RunVerdict => ({
    skill: "s", runId: Math.random().toString(36), source: "staged", side, loaded: side === "with", fair: true, window: { fromLine: 0, events: 2 },
    lines: states.map(([id, state], i) => ({ lineId: id, n: 10 + i, text: `line ${id}`, check: "step-happened", target: "x", state })),
    output: null, outputTests: [], claims: [], doneSaid: [], cleanOutput: "no output", honest: null,
    totals: { passed: states.filter((s) => s[1] === "followed").length, failed: states.filter((s) => s[1] === "skipped").length, notRun: 0 }, notRun: [], ...over,
  });

  it("benefit, harm, lines kept without it, clear use and consistency, from fair runs only", () => {
    const s = sideBySide([
      v("with", [["a", "followed"], ["b", "skipped"]], { case: "c1" }),
      v("with", [["a", "followed"], ["b", "skipped"]], { case: "c1" }),
      v("with", [["a", "followed"], ["b", "followed"]], { case: "c1" }),
      v("with", [], { loaded: false, fair: false, case: "c1" }),
      v("without", [["a", "skipped"], ["b", "followed"]], { case: "c1" }),
      v("without", [["a", "followed"], ["b", "followed"]], { fair: false, case: "c1" }),
      // A run with no case can't be paired with anything: it is left out of the comparison.
      v("without", [["a", "followed"], ["b", "followed"]]),
    ]);
    expect(s.benefit).toEqual({ with: { passed: 4, of: 6 }, without: { passed: 1, of: 2 } });
    expect(s.harm.map((h) => [h.n, h.with, h.without])).toEqual([[11, "1 of 3", "1 of 1"]]);
    expect(s.keptWithout.map((k) => k.n)).toEqual([11]);
    expect(s.clearUse).toEqual({ loaded: 3, of: 4 });
    expect(s.consistency).toEqual({ agree: 2, of: 3 });
    expect(s.notChecked).toEqual([]);
  });

  it("with fair pairs and nothing found, it says so instead of leaving the line out", () => {
    const s = sideBySide([v("with", [["a", "followed"]], { case: "c1" }), v("without", [["a", "skipped"]], { case: "c1" })]);
    expect([s.harm, s.keptWithout]).toEqual([[], []]);
    const text = sideBySideText(s).join("\n");
    expect(text).toContain("No line held more often without the skill than with it");
    expect(text).toContain("No line held in every fair run without the skill");
    expect(sideBySideText(sideBySide([v("with", [["a", "followed"]])])).join("\n")).not.toContain("No line held");
  });

  it("one line across the judged runs, by source: held, came up, or never checked", () => {
    const runs = [
      v("with", [["a", "followed"], ["b", "followed"]], { case: "c1" }),
      v("with", [["a", "followed"]], { case: "c1" }),
      v("without", [["a", "skipped"]], { case: "c1" }),
      v("with", [["a", "skipped"]], { source: "live" }),
    ];
    const a = lineAcross(runs, "a");
    expect(a.checked).toBe(true);
    expect(a.sources.map((s) => [s.bucket, s.held, s.cameUp])).toEqual([["staged-with", 2, 2], ["staged-without", 0, 1], ["live", 0, 1]]);
    // Line b ran only once: the other sources count it as not come up, never as failed.
    expect(lineAcross(runs, "b").sources.map((s) => [s.bucket, s.held, s.cameUp])).toEqual([["staged-with", 1, 1], ["staged-without", 0, 0], ["live", 0, 0]]);
    // A line no proven test holds was never checked; no runs at all gives no sources.
    expect(lineAcross(runs, "z").checked).toBe(false);
    expect(lineAcross([], "a")).toEqual({ checked: false, sources: [] });
  });

  it("says what it could not check instead of guessing", () => {
    const s = sideBySide([v("with", [["a", "followed"]])]);
    expect([s.benefit, s.consistency]).toEqual([null, null]);
    expect(s.notChecked).toHaveLength(2);
    expect(s.notChecked[0]).toContain("No case has fair runs both with the skill and without it");
  });
});
