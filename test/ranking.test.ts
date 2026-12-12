import { describe, expect, it } from "vitest";
import type { RunVerdict } from "../src/core/judge";
import { rankJob, rankingText } from "../src/core/ranking";

const run = (skill: string, side: RunVerdict["side"], task: string, passed: number, failed: number, fair = true): RunVerdict => ({
  skill, runId: `${skill}-${side}-${task}-${passed}-${failed}-${Math.random()}`, case: task, source: "staged", side, loaded: side === "with", fair,
  window: { fromLine: 0, events: 3 },
  lines: [{ lineId: "l1", n: 4, text: "Run the check", check: "step-happened", target: "npm run check", state: passed ? "followed" : "skipped" }],
  output: null, outputTests: [], claims: [], doneSaid: [], cleanOutput: "no output", honest: null,
  totals: { passed, failed, notRun: 0 }, notRun: [],
});

describe("ranking the skills that claim one job", () => {
  it("with 0 proven skills: not enough proof, and what each skill is missing", () => {
    const r = rankJob([{ skillId: "a", verdicts: [] }, { skillId: "b", verdicts: [run("b", "with", "t1", 2, 0)] }]);
    expect(r).toEqual({
      state: "not-enough", proven: 0, needed: 2,
      missing: [{ skillId: "a", why: "No proof run yet." }, { skillId: "b", why: "No task has fair runs both with it and without it yet." }],
    });
    expect(rankingText(r)[0]).toBe("Not enough proof to choose yet: 0 of the 2 skills a ranking needs have proof on the same task. 2 more skills need fair runs with and without it on a task another skill ran.");
  });

  it("with 1 proven skill: still not enough, and an unfair run is no proof", () => {
    const r = rankJob([
      { skillId: "a", verdicts: [run("a", "with", "t1", 3, 1), run("a", "without", "t1", 1, 3)] },
      { skillId: "b", verdicts: [run("b", "with", "t1", 3, 0), run("b", "without", "t1", 0, 3, false)] },
    ]);
    expect(r.state).toBe("not-enough");
    expect(r.state === "not-enough" && r.proven).toBe(1);
    expect(r.state === "not-enough" && r.missing).toEqual([{ skillId: "b", why: "No task has fair runs both with it and without it yet." }]);
  });

  it("with 2 proven skills on the same task: ranked by lift, and every rank shows its runs, checks and lines", () => {
    const r = rankJob(
      [
        { skillId: "a", verdicts: [run("a", "with", "t1", 3, 1), run("a", "without", "t1", 1, 3)] },
        { skillId: "b", verdicts: [run("b", "with", "t1", 4, 0), run("b", "with", "t1", 4, 0), run("b", "without", "t1", 2, 2)] },
        { skillId: "c", verdicts: [run("c", "with", "t2", 4, 0), run("c", "without", "t2", 0, 4)] },
      ],
      (t) => (t === "t1" ? "write the brief" : null),
    );
    if (r.state !== "ranked") throw new Error("expected a ranking");
    expect(r.task).toBe("t1");
    expect(r.ranks.map((k) => [k.rank, k.skillId, k.lift])).toEqual([[1, "a", 50], [1, "b", 50]]);
    expect(r.ranks[1]).toMatchObject({ withSkill: { passed: 8, of: 8, runs: 2 }, withoutSkill: { passed: 2, of: 4, runs: 1 }, linesHeld: { held: 1, of: 1 } });
    expect(r.notRanked).toEqual([{ skillId: "c", why: "Its proof is on a different task from the one the others share." }]);
    const text = rankingText(r);
    expect(text[0]).toBe('Ranked on one task: "write the brief". Each skill is measured by its own proven tests, with it and without it. Fair runs only.');
    expect(text[2]).toBe("  1. b: +50 points. Checks passed 8 of 8 with it (2 runs), 2 of 4 without it (1 run). Lines held in every run: 1 of 1.");
    // No rank appears without the numbers behind it.
    for (const line of text.filter((l) => /^\s+\d+\./.test(l))) expect(line).toMatch(/Checks passed \d+ of \d+ with it \(\d+ runs?\), \d+ of \d+ without it/);
  });

  it("a higher lift ranks first; equal lifts share a rank", () => {
    const r = rankJob([
      { skillId: "low", verdicts: [run("low", "with", "t1", 2, 2), run("low", "without", "t1", 2, 2)] },
      { skillId: "high", verdicts: [run("high", "with", "t1", 4, 0), run("high", "without", "t1", 1, 3)] },
    ]);
    expect(r.state === "ranked" && r.ranks.map((k) => [k.rank, k.skillId, k.lift])).toEqual([[1, "high", 75], [2, "low", 0]]);
  });
});

describe("the connector's get_job carries the ranking", () => {
  it("reads judged runs in a real repo: not enough proof first, then a ranking once two skills share a task", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const { scan, writeScan } = await import("../src/core/scan");
    const { saveRuns } = await import("../src/core/runs");
    const { callTool } = await import("../src/mcp/tools");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-rank-"));
    fs.cpSync(path.join(__dirname, "fixtures", "repo", ".claude"), path.join(root, ".claude"), { recursive: true });
    const result = scan(root);
    writeScan(result, root);
    const job = result.jobs.find((j) => j.claims.length >= 2);
    if (!job) throw new Error("the sample repo needs a job two skills claim");
    const [a, b] = job.claims.map((c) => c.skillId);
    const get = () => (callTool("get_job", { id: job.id }, "real", root) as { data: { ranking: { state: string; text: string[] } } }).data.ranking;
    expect(get().state).toBe("not-enough");
    expect(get().text[0]).toMatch(/^Not enough proof to choose yet: 0 of the 2 skills/);
    saveRuns(a, [run(a, "with", "t1", 3, 1), run(a, "without", "t1", 1, 3)], root);
    saveRuns(b, [run(b, "with", "t1", 4, 0), run(b, "without", "t1", 1, 3)], root);
    const ranked = get();
    expect(ranked.state).toBe("ranked");
    expect(ranked.text[1]).toBe(`  1. ${b}: +75 points. Checks passed 4 of 4 with it (1 run), 1 of 4 without it (1 run). Lines held in every run: 1 of 1.`);
  });
});
