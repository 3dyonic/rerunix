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