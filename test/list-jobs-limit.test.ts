import { describe, expect, it } from "vitest";
import { snapshot, type Snapshot } from "../src/core/data";
import { jobsView } from "../src/mcp/card-views";
import { JOBS_IN_ANSWER, JOBS_IN_CARD, NO_JOB_IN_CARD, NO_JOB_NAMED, SKILLS_PER_JOB, jobsAnswer, matchJobs, topJobs } from "../src/mcp/limits";

// A scan of a home folder and every installed plugin: hundreds of jobs, one claimed by dozens of skills, over a thousand skills with no job.
function big(): Snapshot {
  const s = snapshot("sample");
  const skill = s.skills[0];
  const job = s.jobs[0];
  const skills = Array.from({ length: 1400 }, (_, i) => ({ ...skill, id: `skill-${i}`, name: `skill-${i}`, jobIds: i < 100 ? [`job-${i % 450}`] : [], problem: undefined }));
  const jobs = Array.from({ length: 450 }, (_, i) => ({
    ...job,
    id: `job-${i}`,
    title: i === 7 ? "Fix error messages" : `Job number ${i}`,
    claims: Array.from({ length: i === 300 ? 67 : 1 + (i % 3) }, (_, k) => ({ ...job.claims[0], skillId: `skill-${k}` })),
  }));
  return { ...s, skills, jobs };
}

describe("a long list of jobs is cut short", () => {
  it("list_jobs carries at most 50 jobs, the most-claimed first, with counts and a way to the rest", () => {
    const s = big();
    const a = jobsAnswer(s);
    expect(a.total).toBe(450);
    expect(a.jobs).toHaveLength(JOBS_IN_ANSWER);
    expect(a.jobs[0]).toMatchObject({ id: "job-300", skillCount: 67 });
    expect(a.jobs[0].skills).toHaveLength(SKILLS_PER_JOB);
    expect(a.more).toMatch(/^400 more jobs are not listed here\. Pass query/);
    expect(a.noJobFoundYetTotal).toBe(1300);
    expect(a.noJobFoundYet).toHaveLength(NO_JOB_NAMED);
    expect(JSON.stringify(a).length).toBeLessThan(20_000);
  });

  it("query finds a job by words in its id or title, any case", () => {
    const a = jobsAnswer(big(), "  ERROR messages ");
    expect(a).toMatchObject({ query: "ERROR messages", matched: 1, shown: 1 });
    expect(a.jobs.map((j) => j.id)).toEqual(["job-7"]);
    expect(a.more).toBeUndefined();
    expect(matchJobs(big().jobs, "no such words")).toEqual([]);
  });

  it("a short list keeps the scan's order and says nothing is left out", () => {
    const s = snapshot("sample");
    const a = jobsAnswer(s);
    expect(a.jobs.map((j) => j.id)).toEqual(s.jobs.map((j) => j.id));
    expect(a.more).toBeUndefined();
    expect(topJobs(s.jobs, 1000)).toBe(s.jobs);
  });

  it("the jobs card shows at most 25 jobs and 5 skills with no job, and says how many it left out", () => {
    const v = jobsView(big(), null);
    expect(v.sections[0].rows).toHaveLength(JOBS_IN_CARD);
    expect(v.sections[0].rows[0].sub).toBe("67 skills claim it · skill-0, skill-1, skill-2, skill-3, skill-4 and 62 more");
    expect(v.footer).toBe("Showing 25, the most-claimed first. 425 more in the app's Jobs page.");
    expect(v.sections[1].rows).toHaveLength(NO_JOB_IN_CARD + 1);
    expect(v.sections[1].rows.at(-1)).toEqual({ title: "1295 more", sub: "Listed on the app's Skills page." });
    expect(v.meta).toBe("450 jobs · 0 proven · from sample data, not your own skills");
    expect(JSON.stringify(v).length).toBeLessThan(20_000);
  });
});
