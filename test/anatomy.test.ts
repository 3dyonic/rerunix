import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { anatomyOfFile, anatomySummary, readAnatomy, readStoredAnatomy, splitParts, splitStep, writeAnatomy } from "../src/core/anatomy";
import { recordPair } from "../src/core/loops";
import { absolute, pretty } from "../src/core/paths";
import { scan } from "../src/core/scan";

const skills = path.join(__dirname, "fixtures/repo/.claude/skills");
const deckSkill = () => anatomyOfFile("write-flow-copy", path.join(skills, "write-flow-copy/SKILL.md"));

describe("skill anatomy", () => {
  it("skips a line that is only a comment, however the comment closes", () => {
    const markdown = [
      "---",
      "name: demo",
      "description: Use when writing a label.",
      "---",
      "## Rules",
      "<!-- a note to the author -->",
      "<!-- closed the other way --!>",
      "  <!-- <SCRIPT type='x'>not a line</SCRIPT > -->  ",
      "- Never write Submit on a button.",
    ].join("\n");
    const a = readAnatomy({ skillId: "demo", markdown, files: [] });
    expect(a.lines.map((l) => l.text)).toEqual(["Use when writing a label.", "Never write Submit on a button."]);
  });

  it("counts write-flow-copy as the hand count does: 38 lines", () => {
    const a = deckSkill();
    expect(a.instructionLines).toBe(38);
    expect(a.kinds).toEqual({ when: 3, input: 5, step: 7, rule: 12, output: 1, promise: 10, unsorted: 0 });
    expect(a.heldBy).toEqual({ script: 0, tool: 0, template: 1, words: 37 });
    expect(a.notJudged.map((s) => s.section)).toEqual(["Approach", "Next", "About the makers"]);
    expect(anatomySummary(a).split("\n")).toEqual([
      "write-flow-copy   38 instruction lines",
      "Kind      When 3 · Input 5 · Step 7 · Rule 12 · Output 1 · Promise 10",
      "Held by   Script 0 · Tool 0 · Template 1 · Words only 37",
      "Not judged: Approach, Next, About the makers",
    ]);
  });

  it("keeps each line's number, exact words and hash", () => {
    const a = deckSkill();
    const line = a.lines.find((l) => l.text === 'No button reads "Submit", "OK" or "Click here"');
    expect(line).toMatchObject({ n: 56, kind: "promise", heldBy: "words", section: "Done When" });
    expect(line?.hash).toMatch(/^[0-9a-f]{12}$/);
    // The line under the Inputs bullets is its own Input line, the fifth.
    expect(a.lines.filter((l) => l.kind === "input")[4]).toMatchObject({ n: 19 });
    expect(new Set(a.lines.map((l) => l.id)).size).toBe(a.lines.length);
  });

  it("splits a numbered item into one Step and its Rules", () => {
    expect(splitStep("Buttons and labels. A button names its action.")).toEqual({ step: "Buttons and labels", rest: "A button names its action." });
    expect(splitStep("Glossary check: each term used one way")).toEqual({ step: "Glossary check", rest: "each term used one way" });
    expect(splitStep("See 90n.ai for more")).toEqual({ step: "See 90n.ai for more", rest: "" });
    expect(splitParts('An empty field gets an instruction ("Enter your name"); a wrong entry gets a description. No error blames the user.')).toHaveLength(3);
    const a = deckSkill();
    expect(a.lines.filter((l) => l.n === 28).map((l) => l.kind)).toEqual(["step", "rule", "rule", "rule", "rule", "rule"]);
  });

  const MD = [
    "---",
    "name: lint-copy",
    "description: Use when the copy needs a lint pass.",
    "allowed-tools: Read, Bash(npm run lint:*)",
    "---",
    "# Lint copy",
    "## Steps",
    "1. Run scripts/lint_strings.py on the deck.",
    "2. Check the build. Run `npm run lint` before you finish.",
    "3. Open the file with Read first.",
    "```bash",
    "# the full check",
    "npx vitest run",
    "```",
    "## House notes",
    "Something Rerunix has no heading for.",
  ].join("\n");

  it("tags a line Script only when the named file is in the skill folder", () => {
    const withFile = readAnatomy({ skillId: "lint-copy", markdown: MD, files: ["SKILL.md", "scripts/lint_strings.py"] });
    expect(withFile.lines.find((l) => l.n === 8)).toMatchObject({ kind: "step", heldBy: "script", scripts: ["scripts/lint_strings.py"], missingFiles: [] });
    const without = readAnatomy({ skillId: "lint-copy", markdown: MD, files: ["SKILL.md"] });
    expect(without.lines.find((l) => l.n === 8)).toMatchObject({ heldBy: "words", scripts: [], missingFiles: ["scripts/lint_strings.py"] });
    expect(anatomySummary(without)).toContain("Names a missing file: line 8 (scripts/lint_strings.py)");
  });

  it("tags Tool for a named command, a front matter tool and a shell block", () => {
    const a = readAnatomy({ skillId: "lint-copy", markdown: MD, files: [] });
    expect(a.lines.find((l) => l.text.startsWith("Run `npm run lint`"))).toMatchObject({ kind: "rule", heldBy: "tool", commands: ["npm run lint"] });
    expect(a.lines.find((l) => l.n === 10)).toMatchObject({ heldBy: "tool", tools: ["Read"] });
    expect(a.lines.find((l) => l.n === 11)).toMatchObject({ kind: "rule", heldBy: "tool", commands: ["npx vitest run"] });
  });

  it("finds a script of the skill by bare name, after a folder variable, or with no extension, and a Claude tool named in code", () => {
    const md = [
      "---", "name: parse-docs", "description: Use to parse a scan.", "---",
      "## Steps",
      "1. Run `parse.py` on the scan.",
      "2. Use `$SKILL_DIR/scripts/parse.py` from any folder.",
      "3. Run `scripts/task-start PLAN 1` first.",
      "4. Ask with `AskUserQuestion` before you start.",
      "5. Run `helper.py` once.",
    ].join("\n");
    const a = readAnatomy({ skillId: "parse-docs", markdown: md, files: ["SKILL.md", "scripts/parse.py", "scripts/task-start", "a/helper.py", "b/helper.py"] });
    const held = (n: number) => a.lines.find((l) => l.n === n && l.kind === "step");
    expect(held(6)).toMatchObject({ heldBy: "script", scripts: ["scripts/parse.py"] });
    expect(held(7)).toMatchObject({ heldBy: "script", scripts: ["scripts/parse.py"] });
    expect(held(8)).toMatchObject({ heldBy: "script", scripts: ["scripts/task-start"] });
    expect(held(9)).toMatchObject({ heldBy: "tool", tools: ["AskUserQuestion"] });
    // Two files share the name: the bare name points at neither.
    expect(held(10)).toMatchObject({ heldBy: "words", scripts: [] });
  });

  it("guesses nothing: an unknown heading makes its lines Unsorted, outside every count", () => {
    const a = readAnatomy({ skillId: "lint-copy", markdown: MD, files: [] });
    expect(a.kinds.unsorted).toBe(1);
    expect(a.instructionLines).toBe(a.lines.length - 1);
    expect(Object.values(a.heldBy).reduce((x, y) => x + y, 0)).toBe(a.instructionLines);
    expect(anatomySummary(a)).toContain("Unsorted: 1 lines");
  });

  it("reads every fixture skill without error, each line tagged or Unsorted", () => {
    for (const id of fs.readdirSync(skills)) {
      const a = anatomyOfFile(id, path.join(skills, id, "SKILL.md"));
      expect(a.lines.every((l) => l.kind && l.heldBy)).toBe(true);
    }
  });

  it("gives the same bytes twice and stores one file per SKILL.md hash", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-anat-"));
    const first = writeAnatomy(deckSkill(), root);
    const bytes = fs.readFileSync(first);
    const second = writeAnatomy(deckSkill(), root);
    expect(second).toBe(first);
    expect(fs.readFileSync(second).equals(bytes)).toBe(true);
    expect(path.basename(first)).toMatch(/^write-flow-copy@[0-9a-f]{12}\.json$/);
    expect(readStoredAnatomy("write-flow-copy", deckSkill().skillHash, root)).toEqual(deckSkill());
    const changed = readAnatomy({ skillId: "write-flow-copy", markdown: "## Done When\n- A new promise line\n" });
    expect(writeAnatomy(changed, root)).not.toBe(first);
    expect(fs.readdirSync(path.join(root, ".rerunix/anatomy"))).toHaveLength(2);
  });
});

describe("skills under the home folder", () => {
  it("reads the rating lines of a skill whose saved path starts with ~", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "rx-home-"));
    const before = process.env.HOME;
    process.env.HOME = home;
    try {
      const root = path.join(home, "work/repo");
      const dir = path.join(root, ".claude/skills/ux-copy");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "SKILL.md"), '---\nname: ux-copy\ndescription: Use for "fix my error messages".\n---\n## Done when\n- Every error message says what to do next\n');
      const skill = scan(root).skills[0];
      expect(skill.path.startsWith("~")).toBe(true);
      expect(absolute(skill.path)).toBe(path.join(dir, "SKILL.md"));
      expect(pretty(absolute(skill.path))).toBe(skill.path);
      const pair = recordPair(root, { jobId: "fix-my-error-messages", jobTitle: "Fix my error messages", skill, file: "a.tsx", withSkill: [], noSkill: [], run: { withSkill: "a", noSkill: "b" } });
      expect(pair.criteria.map((c) => c.text)).toContain("Every error message says what to do next");
    } finally {
      process.env.HOME = before;
    }
  });
});

describe("anatomy as the screens show it", async () => {
  const { anatomyFor, anatomyView } = await import("../src/core/anatomy-view");
  const { anatomyOfFile } = await import("../src/core/anatomy");
  const { snapshot } = await import("../src/core/data");
  const { scan: scanRepo, writeScan: saveScan } = await import("../src/core/scan");
  const repo = path.join(__dirname, "fixtures", "repo");
  const file = path.join(repo, ".claude/skills/write-flow-copy/SKILL.md");

  it("keeps the reader's counts", () => {
    const r = anatomyOfFile("write-flow-copy", file);
    const v = anatomyView(r);
    expect(v.instructionLines).toBe(r.instructionLines);
    expect(v.ladder).toEqual({ script: r.heldBy.script, tool: r.heldBy.tool, template: r.heldBy.template, words: r.heldBy.words });
    expect(v.parts.reduce((n, p) => n + p.lines, 0)).toBe(r.instructionLines);
    expect(v.lines).toHaveLength(r.lines.length);
    expect(v.lines.every((l) => l.holdsToday && l.canCheck)).toBe(true);
    expect(v.runs).toBeUndefined();
  });

  it("counts every line the list shows in the headline, when most lines are unsorted", () => {
    const md = ["---", "name: typer", "description: Use when typing a CLI.", "---", "## Usage",
      "Typer reads the type hints.", "", "It builds the help text.", "", "Options come from defaults."].join("\n");
    const r = readAnatomy({ skillId: "typer", markdown: md, files: [] });
    const v = anatomyView(r);
    expect(r.instructionLines).toBe(1);
    expect(v.lines).toHaveLength(4);
    expect(v.headline).toBe("4 lines read: 1 asks for something, and 3 are unsorted: Rerunix can’t tell what they ask. Of the 1, 1 is held by words only.");
    expect(anatomySummary(r).split("\n")[0]).toBe("typer   4 lines read: 1 instruction lines, 3 unsorted");
  });

  it("has sorted plus unsorted equal to the lines shown, on every skill in the sample repo", () => {
    const found = scan(repo).skills.filter((s) => !s.problem);
    expect(found.length).toBeGreaterThan(2);
    for (const s of found) {
      const r = anatomyOfFile(s.id, path.isAbsolute(absolute(s.path)) ? absolute(s.path) : path.join(repo, s.path));
      const v = anatomyView(r);
      expect(r.instructionLines + r.kinds.unsorted).toBe(v.lines.length);
      expect(v.parts.reduce((n, p) => n + p.lines, 0)).toBe(v.lines.length);
      const first = Number(v.headline.split(" ")[0]);
      expect(first).toBe(r.kinds.unsorted ? v.lines.length : r.instructionLines);
    }
  });

  it("says what can check each line from the skill's own tests, and sends only the rest to the person", () => {
    const md = ["---", "name: demo", "description: Use for a demo.", "---", "## Rules",
      "- Never write \"Click here\".", "- Every reply is under 60 words.", "- Run `git stash pop && sleep 2` first.", "- Keep the tone warm."].join("\n");
    const v = anatomyView(readAnatomy({ skillId: "demo", markdown: md, files: [] }));
    const say = (start: string) => v.lines.find((l) => l.text.startsWith(start))!.canCheck;
    expect(say("Never write")).toMatch(/text this line bans/);
    expect(say("Every reply")).toMatch(/^A script checks it on a recorded pair, with and without the skill \(length limit\)/);
    expect(say("Run `git stash")).toMatch(/^Its test was dropped \(.*\) It waits on your rating list\.$/);
    expect(say("Keep the tone")).toBe("No check fits this line. It waits on your rating list.");
  });

  it("gives each skill card the held count its anatomy page shows, or why it was not read", async () => {
    const { heldCountFor } = await import("../src/core/anatomy-view");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-held-"));
    fs.cpSync(path.join(repo, ".claude"), path.join(root, ".claude"), { recursive: true });
    saveScan(scanRepo(root), root);
    const snap = snapshot("real", root);
    expect(heldCountFor(snap, "write-flow-copy")).toEqual({ held: 1, total: 38 });
    for (const s of snap.skills.filter((k) => !k.problem)) {
      const a = anatomyFor(snap, s.id)!;
      expect(heldCountFor(snap, s.id)).toEqual({ held: a.ladder.script + a.ladder.tool + a.ladder.template, total: a.lines.length });
    }
    expect(heldCountFor(snap, "broken-skill")).toEqual({ notChecked: "Not checked: its front matter can’t be read, so its lines were not read." });
    expect(heldCountFor(snap, "nope")).toEqual({ notChecked: "Not checked: its SKILL.md could not be read." });
  });

  it("calls a script line \"Names a script\" in the list and the detail until sessions show it ran", async () => {
    const { lineHold } = await import("../src/core/anatomy-view");
    const md = ["---", "name: demo", "description: Use for a demo.", "---", "## Steps", "1. Run `python3 scripts/check.py` before you report."].join("\n");
    const v = anatomyView(readAnatomy({ skillId: "demo", markdown: md, files: ["scripts/check.py"] }));
    const line = v.lines.find((l) => l.heldBy === "script")!;
    const fromFile = { label: "Names a script", reason: line.holdsToday };
    const none = { skillId: "demo", sessionsRead: 0, listedIn: 0, loadedIn: 0, judged: 0, notJudged: [], instructionLines: 2, onlySaysIt: [], skillSide: [] };
    expect(lineHold(line, null)).toEqual(fromFile);
    expect(lineHold(line, { ...none, state: "not-allowed", lines: [] })).toEqual(fromFile);
    expect(lineHold(line, { ...none, state: "never-loaded", lines: [] })).toEqual(fromFile);
    const seen = { lineId: line.id, n: line.n, kind: "Step", text: line.text, check: "step-happened" as const, conditional: false, counts: { followed: 5, skipped: 2, broken: 0, "did-not-come-up": 1 }, sessions: [] };
    expect(lineHold(line, { ...none, state: "seen", loadedIn: 8, judged: 8, lines: [seen] })).toEqual({
      label: "Script · ran in 5 of 7 sessions",
      reason: "It ran in 5 of the 7 sessions where the line came up after the skill was loaded.",
    });
  });

  it("sorts more lines by fixed rules, and leaves the rest unsorted with why", async () => {
    const { anatomyCensus } = await import("../src/core/anatomy");
    const { unsortedWhy } = await import("../src/core/anatomy-view");
    const md = [
      "---", "name: demo", "description: Use for a demo.", "---",
      "Intro words here.",
      "## Common Workflows", "1. Open the file first.",
      "## Report", "A table with one row per finding.",
      "## Degradation", "Always say which source failed before you go on.", "", "Use when the main source is down.", "",
      "STS:", "", "| a | b |", "", "Nice tone.",
    ].join("\n");
    const r = readAnatomy({ skillId: "demo", markdown: md, files: [] });
    const kind = (t: string) => r.lines.find((l) => l.text.startsWith(t))?.kind;
    // A plural heading word counts, and a "Report" heading holds the output.
    expect(kind("Open the file first")).toBe("step");
    expect(kind("A table with one row")).toBe("output");
    // Under a heading Rerunix does not know, a whole sentence that asks is a rule, and "Use when" is a when.
    expect(kind("Always say which source failed")).toBe("rule");
    expect(kind("Use when the main source")).toBe("when");
    // A label with a colon, a table row and a short phrase stay unsorted, and each says why.
    for (const t of ["STS:", "| a | b |", "Nice tone.", "Intro words here."]) expect(kind(t), t).toBe("unsorted");
    expect(unsortedWhy(r.lines.find((l) => l.text === "Nice tone.")!)).toBe("under “Degradation”, a heading Rerunix does not know, and it does not read as an instruction");
    expect(unsortedWhy(r.lines.find((l) => l.text === "Intro words here.")!)).toBe("before the first heading, and it does not read as an instruction");
    const census = anatomyCensus([r, r]);
    expect(census.split("\n")[0]).toBe(`1 skill, ${r.lines.length} lines read`);
    expect(census).toContain("  Unsorted       4  ");
    expect(census).toContain("      3  Degradation");
  });

  it("writes each instruction's kind and hold beside its own line in the source view, and says unsorted", async () => {
    const { sourceMargin } = await import("../src/core/anatomy-view");
    const md = ["---", "name: demo", "description: Use for a demo.", "---", "## Steps", "1. Run `python3 scripts/check.py` first.", "", "## Notes", "Plain words here."].join("\n");
    const v = anatomyView(readAnatomy({ skillId: "demo", markdown: md, files: ["scripts/check.py"] }));
    const m = sourceMargin(v);
    expect(m.get(3)?.map((x) => x.text)).toEqual(["When · Words only"]);
    expect(m.get(6)?.map((x) => x.text)).toEqual(["Step · Names a script"]);
    expect(m.get(9)?.map((x) => x.text)).toEqual(["Unsorted: under “Notes”, a heading Rerunix does not know, and it does not read as an instruction"]);
    expect(m.has(5)).toBe(false);
    expect([...m.values()].flat().map((x) => x.lineId).sort()).toEqual(v.lines.map((l) => l.id).sort());
  });

  it("is read from the file in a real repo, with no sample data", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-anat-view-"));
    fs.cpSync(path.join(repo, ".claude"), path.join(root, ".claude"), { recursive: true });
    saveScan(scanRepo(root), root);
    const snap = snapshot("real", root);
    expect(snap.anatomies).toEqual([]);
    expect(anatomyFor(snap, "write-flow-copy")?.instructionLines).toBeGreaterThan(0);
    expect(anatomyFor(snap, "broken-skill")).toBeNull();
    expect(anatomyFor(snap, "nope")).toBeNull();
  });
});

describe("headings Rerunix does not know", () => {
  const md = [
    "---", "name: form-design", "description: Use for a form.", "---",
    "# Form design",
    "## Layout",
    "Forms are hard to get right.",
    "- Use one column",
    "- Group related fields",
    "- Column drop: reduce columns at smaller sizes",
    "- Settings mode: Adjust parameters",
    "- Labels: never placeholder-only",
    "## Labels and Instructions",
    "1. Put the label above the field",
    "## Form layout rules",
    "Keep the form short.",
    "## Worked examples",
    "- A sign-up form",
    "## Review checklist",
    "- Every field has a label",
  ].join("\n");
  const a = readAnatomy({ skillId: "form-design", markdown: md, files: [] });
  const kindOf = (text: string) => a.lines.find((l) => l.text === text)?.kind;

  it("reads a list item under an unknown heading as a rule, and leaves a paragraph unsorted", () => {
    expect(kindOf("Use one column")).toBe("rule");
    expect(kindOf("Group related fields")).toBe("rule");
    expect(kindOf("Put the label above the field")).toBe("rule");
    expect(kindOf("Forms are hard to get right.")).toBe("unsorted");
    // A description of a thing is not an instruction, unless it holds a word like "never".
    expect(kindOf("Column drop: reduce columns at smaller sizes")).toBe("unsorted");
    expect(kindOf("Settings mode: Adjust parameters")).toBe("unsorted");
    expect(kindOf("Labels: never placeholder-only")).toBe("rule");
  });

  it("sorts a heading by a word it holds", () => {
    expect(kindOf("Keep the form short.")).toBe("rule");
    expect(kindOf("Every field has a label")).toBe("promise");
    expect(kindOf("A sign-up form")).toBeUndefined();
    expect(a.notJudged.map((s) => s.section)).toEqual(["Worked examples"]);
  });
});
