import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { jobs } from "../mock/sample";
import { jobNotChecked, NOT_CHECKED } from "../src/core/not-checked";

const root = path.join(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const CARDS = ["components/jobs/JobCard.tsx", "components/jobs/JobList.tsx", "components/skills/SkillCard.tsx"];

describe("every card shows a result or why it has none", () => {
  it("gives each sample job either a result or a reason from the closed list", () => {
    const reasons = new Set<string>(Object.values(NOT_CHECKED));
    for (const j of jobs) {
      const why = jobNotChecked(j);
      if (j.result) expect(why).toBeNull();
      else expect(reasons.has(why!)).toBe(true);
    }
    expect(jobNotChecked({ result: null, pendingRatings: 2 })).toBe(NOT_CHECKED.waitingRating);
    expect(jobNotChecked({ result: null, pendingRatings: 0 })).toBe(NOT_CHECKED.noRun);
  });

  it("has a not checked line in every card template", () => {
    for (const f of CARDS) expect(read(f), f).toMatch(/jobNotChecked|notChecked/);
  });

  it("writes no not checked reason of its own in a card template", () => {
    const own: string[] = [];
    for (const f of CARDS.map((c) => path.join(root, c))) {
      fs.readFileSync(f, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/["'`]Not checked: /.test(line)) own.push(`${path.relative(root, f)}:${i + 1}`);
        });
    }
    expect(own).toEqual([]);
  });
});
