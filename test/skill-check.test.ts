import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkSkill, findUseWhen } from "../src/core/skill-check";

const pdes = path.join(__dirname, "fixtures/repo/.claude/skills/pdes-ux-writing/SKILL.md");

describe("rerunix check shape gate", () => {
  it("passes a readable skill and reports missing house sections", () => {
    const r = checkSkill("pdes-ux-writing", pdes);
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

  it("reports the description's word count", () => {
    expect(checkSkill("pdes-ux-writing", pdes).report.descriptionWords).toBeGreaterThan(0);
  });

  it("fails when name does not match folder", () => {
    const r = checkSkill("pdes-ux-writing", pdes);
    expect(r.fails.find((f) => f.kind === "name")).toBeUndefined();
    const bad = path.join(__dirname, "fixtures/repo/.claude/skills/broken-skill/SKILL.md");
    expect(checkSkill("broken-skill", bad).fails.some((f) => f.kind === "name" || f.kind === "yaml")).toBe(true);
  });
});