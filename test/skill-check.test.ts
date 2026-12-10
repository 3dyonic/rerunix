import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkSkill } from "../src/core/skill-check";

const pdes = path.join(__dirname, "fixtures/repo/.claude/skills/pdes-ux-writing/SKILL.md");

describe("rerunix check shape gate", () => {
  it("passes a readable skill and reports missing house sections", () => {
    const r = checkSkill("pdes-ux-writing", pdes);
    expect(r.fails).toEqual([]);
    expect(r.report.missingSections.length).toBeGreaterThan(0);
    expect(r.report.useWhen).toMatch(/use when/i);
  });

  it("fails when name does not match folder", () => {
    const r = checkSkill("pdes-ux-writing", pdes);
    expect(r.fails.find((f) => f.kind === "name")).toBeUndefined();
    const bad = path.join(__dirname, "fixtures/repo/.claude/skills/broken-skill/SKILL.md");
    expect(checkSkill("broken-skill", bad).fails.some((f) => f.kind === "name" || f.kind === "yaml")).toBe(true);
  });
});