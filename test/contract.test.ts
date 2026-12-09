import { describe, expect, it } from "vitest";
import { z } from "zod";
import * as S from "../src/api/schema";
import * as sample from "../mock/sample";

describe("sample data follows the API contract", () => {
  const cases: [string, z.ZodTypeAny, unknown][] = [
    ["sources", z.array(S.Source), sample.sources],
    ["skills", z.array(S.Skill), sample.skills],
    ["jobs", z.array(S.Job), sample.jobs],
    ["ratingLoops", z.array(S.RatingLoop), sample.ratingLoops],
    ["promises", z.array(S.Promises), sample.promises],
    ["observed", z.array(S.ObservedUse), sample.observed],
    ["testRuns", z.array(S.TestRunSummary), sample.testRuns],
    ["impact", S.Impact, sample.impact],
    ["anatomies", z.array(S.Anatomy), sample.anatomies],
    ["drafts", z.array(S.Draft), sample.drafts],
  ];
  for (const [name, schema, data] of cases) {
    it(name, () => {
      const r = schema.safeParse(data);
      expect(r.success, r.success ? "" : JSON.stringify(r.error.issues.slice(0, 3))).toBe(true);
    });
  }

  it("every id a job or skill points at exists", () => {
    const skillIds = new Set(sample.skills.map((s) => s.id));
    const jobIds = new Set(sample.jobs.map((j) => j.id));
    for (const j of sample.jobs) {
      for (const c of j.claims) expect(skillIds.has(c.skillId), `${j.id} → ${c.skillId}`).toBe(true);
      for (const row of j.result?.byCheck ?? []) expect(j.checks.some((c) => c.id === row.checkId), `${j.id} check ${row.checkId}`).toBe(true);
    }
    for (const s of sample.skills) for (const id of s.jobIds) expect(jobIds.has(id), `${s.id} → ${id}`).toBe(true);
  });

  it("the examples avoid WCAG", () => {
    expect(JSON.stringify(sample)).not.toMatch(/WCAG/);
  });
});
