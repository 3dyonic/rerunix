import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkSkill, findUseWhen, sharedClaims, triggerPhrases, judgeTools, longSteps, namedPaths, skillMentions, splitToolList, toolOf } from "../src/core/skill-check";

const deckText = path.join(__dirname, "fixtures/repo/.claude/skills/write-flow-copy/SKILL.md");

describe("rerunix check shape gate", () => {
  it("passes a readable skill and reports missing house sections", () => {
    const r = checkSkill("write-flow-copy", deckText);
    expect(r.fails).toEqual([]);
    expect(r.report.missingSections.length).toBeGreaterThan(0);
    expect(r.report.useWhen).toMatch(/use when/i);
  });

  it("finds when to use a skill, with up to six words between use and when", () => {
    expect(findUseWhen("Writes copy. Use when the user asks for a label.")).toBe("Use when the user asks for a label");
    expect(findUseWhen("Use this skill when reviewing a pull request.")).toBe("Use this skill when reviewing a pull request");
    expect(findUseWhen("Use only when the repo has tests.")).toBe("Use only when the repo has tests");
    expect(findUseWhen("Used by designers when they review screens.")).toBeUndefined();
    expect(findUseWhen("Useful when you need a table.")).toBeUndefined();
    expect(findUseWhen("Use it. When done, stop.")).toBeUndefined();
    expect(findUseWhen("Use for one two three four five six seven when x.")).toBeUndefined();
  });

  it("counts only headings about the skill itself as why and when", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-why-"));
    const write = (name: string, body: string) => {
      fs.mkdirSync(path.join(dir, name));
      const p = path.join(dir, name, "SKILL.md");
      fs.writeFileSync(p, `---\nname: ${name}\ndescription: Writes things.\n---\n${body}`);
      return checkSkill(name, p).report;
    };
    const good = write("good", "## Why this skill exists\nx\n## When to use\ny\n");
    expect(good.saysWhy).toBe(true);
    expect(good.saysWhen).toBe("section");
    const topic = write("topic", "## Why repositories fail\nx\n## When to use surveys\ny\n");
    expect(topic.saysWhy).toBe(false);
    expect(topic.saysWhen).toBe("no");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("splits tool lists without breaking bracketed rules", () => {
    expect(splitToolList("Bash(git add:*), Read, Grep")).toEqual(["Bash(git add:*)", "Read", "Grep"]);
    expect(splitToolList("Bash(npm run test) Read")).toEqual(["Bash(npm run test)", "Read"]);
    expect(splitToolList(["Read", "Write, Edit"])).toEqual(["Read", "Write", "Edit"]);
    expect(toolOf("Bash(${CLAUDE_SKILL_DIR}/scripts/x.py)")).toBe("Bash");
  });

  it("marks each named tool as built in, seen, written without its server, or unknown", () => {
    const seen = new Set(["mcp__mem__write_lesson", "mcp__browser__click"]);
    const r = judgeTools(
      [
        { name: "Read", where: "front matter" },
        { name: "mcp__browser__click", where: "body" },
        { name: "mcp__browser__*", where: "front matter" },
        { name: "write_lesson", where: "front matter" },
        { name: "web_fetch", where: "front matter" },
      ],
      seen,
    );
    expect(r.map((x) => x.status)).toEqual(["built-in", "seen", "seen", "short-name", "unknown"]);
    expect(r[3].fullName).toBe("mcp__mem__write_lesson");
  });

  it("does not guess when the sessions were not read: a tool that is not built in is not checked", () => {
    const r = judgeTools([{ name: "Read", where: "front matter" }, { name: "mcp__a__b", where: "body", line: 9 }, { name: "web_fetch", where: "front matter" }], undefined);
    expect(r.map((x) => x.status)).toEqual(["built-in", "not-checked", "not-checked"]);
    expect(r[1].line).toBe(9);
  });

  it("names the line each tool is written on, outside code blocks", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-toolline-"));
    const file = path.join(dir, "notes", "SKILL.md");
    fs.mkdirSync(path.dirname(file));
    fs.writeFileSync(file, "---\nname: notes\ndescription: Saves notes.\nallowed-tools:\n  - Read\n  - mcp__notes__save\n---\n\n```\nmcp__notes__load\n```\nThen call mcp__notes__load to read them back.\n");
    const t = checkSkill("notes", file).report.toolFindings ?? [];
    expect(t.map((x) => [x.name, x.line])).toEqual([["Read", 5], ["mcp__notes__save", 6], ["mcp__notes__load", 12]]);
  });

  it("front matter that does not parse is not read: no guess about its name or description", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-unparsed-"));
    const file = path.join(dir, "broken", "SKILL.md");
    fs.mkdirSync(path.dirname(file));
    fs.writeFileSync(file, '---\nname: broken\ndescription: "an open quote\n---\n\n# Broken\n');
    const r = checkSkill("broken", file);
    expect(r.fails.map((f) => f.kind)).toEqual(["yaml"]);
    expect(r.report.frontMatterUnread).toMatch(/quote/i);
  });

  it("names no full tool when several servers have a tool of that name", () => {
    const [f] = judgeTools([{ name: "search", where: "front matter" }], new Set(["mcp__a__search", "mcp__b__search"]));
    expect(f.status).toBe("short-name");
    expect(f.fullName).toBeUndefined();
    expect(f.sameEnd).toBe(2);
  });

  it("counts numbered steps over 20 words, outside code blocks", () => {
    const long = "1. " + "word ".repeat(21);
    const body = ["1. Short step.", long, "```", long, "```", "- " + "word ".repeat(30)].join("\n");
    expect(longSteps(body)).toEqual([{ line: 2, words: 21 }]);
  });

  it("finds the skills a skill mentions, and which are not here", () => {
    const names = new Set(["tdd", "code-review", "self"]);
    const body = [
      "Run the `tdd` skill first.",
      "Then use the code-review skill.",
      "Hand off to the `aws-cdk` skill.",
      "When building a `pdf-editor` skill, keep it short.",
      "This is a self-contained skill.",
      "```",
      "use the `ghost` skill",
      "```",
      "See [review](../code-review/SKILL.md).",
      "Back to `self`.",
    ].join("\n");
    const m = skillMentions(body, names, "self");
    expect(m).toEqual([
      { name: "tdd", line: 1, here: true, linked: false },
      { name: "code-review", line: 2, here: true, linked: true },
      { name: "aws-cdk", line: 3, here: false, linked: false },
    ]);
  });

  it("fails a link that leads nowhere, and only reports a path in backticks", () => {
    const body = [
      "See [connectors](../../CONNECTORS.md) and [here](references/here.md).",
      "Run `scripts/run.py` first.",
      "- **Example**: `scripts/rotate_pdf.py` for PDF rotation",
      "Your `package.json` and `src/app.ts` stay as they are.",
      "```",
      "[x](gone.md)",
      "```",
      "Docs at [site](https://example.com/a.md) and `scripts/...`.",
    ].join("\n");
    expect(namedPaths(body)).toEqual([
      { path: "../../CONNECTORS.md", line: 1, link: true },
      { path: "references/here.md", line: 1, link: true },
      { path: "scripts/run.py", line: 2, link: false },
    ]);
  });

  it("lists the quoted trigger phrases in the description, and no template slot", () => {
    const d = `Use when someone says "check my survey for bias", 'write up the crit', or “why not option B”. Not for "<scene> - bad" or "{name}". Say "check my survey for bias," again. Don't use it for it's own sake.`;
    expect(triggerPhrases(d)).toEqual(["check my survey for bias", "write up the crit", "why not option B"]);
  });

  it("lists the other skills that claim the same job or quote the same trigger phrase", () => {
    const skills = [
      { id: "a", description: 'Use when someone says "why not option B" or "Design review deck".' },
      { id: "b", description: 'Use when someone says "design review deck".' },
      { id: "c", description: 'Use when someone says "why not option B".' },
      { id: "d", description: "Nothing quoted." },
    ];
    const jobs = [
      { title: "Write release notes", claims: [{ skillId: "a" }, { skillId: "d" }] },
      { title: "Plan sprint", claims: [{ skillId: "b" }] },
    ];
    const s = sharedClaims(skills, jobs);
    expect(s.get("a")).toEqual([
      { skill: "b", jobs: [], triggers: ["Design review deck"] },
      { skill: "c", jobs: [], triggers: ["why not option B"] },
      { skill: "d", jobs: ["Write release notes"], triggers: [] },
    ]);
    expect(s.get("d")).toEqual([{ skill: "a", jobs: ["Write release notes"], triggers: [] }]);
    expect(s.has("e")).toBe(false);
  });

  it("reports the description's word count", () => {
    expect(checkSkill("write-flow-copy", deckText).report.descriptionWords).toBeGreaterThan(0);
  });

  it("fails when name does not match folder", () => {
    const r = checkSkill("write-flow-copy", deckText);
    expect(r.fails.find((f) => f.kind === "name")).toBeUndefined();
    const bad = path.join(__dirname, "fixtures/repo/.claude/skills/broken-skill/SKILL.md");
    expect(checkSkill("broken-skill", bad).fails.some((f) => f.kind === "name" || f.kind === "yaml")).toBe(true);
  });
});