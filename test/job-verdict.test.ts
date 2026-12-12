import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { RunVerdict } from "../src/core/judge";
import type { FolderRecord } from "../src/core/history";
import { rankJob } from "../src/core/ranking";
import { jobVerdict, liftLine, rankChange, verdictWords } from "../src/core/job-verdict";

const folder = (hash: string, files: Record<string, string> = { "SKILL.md": hash }): FolderRecord => ({ hash, files });

let n = 0;
const run = (skill: string, side: RunVerdict["side"], task: string, passed: number, failed: number, f?: FolderRecord, ranAt?: string): RunVerdict => ({
  skill, runId: `${skill}-${side}-${task}-${n++}`, case: task, source: "staged", side, loaded: side === "with", fair: true,
  window: { fromLine: 0, events: 3 },
  lines: [{ lineId: "l1", n: 4, text: "Run the check", check: "step-happened", target: "npm run check", state: passed ? "followed" : "skipped" }],
  output: null, outputTests: [], claims: [], doneSaid: [], cleanOutput: "no output", honest: null,
  totals: { passed, failed, notRun: 0 }, notRun: [],
  ...(f ? { folder: f } : {}), ...(ranAt ? { ranAt } : {}),
});

const name = (id: string) => id;

describe("the verdict a job's ranking shows first", () => {
  const two = () =>
    rankJob([
      { skillId: "kit", verdicts: [run("kit", "with", "t1", 5, 1), run("kit", "without", "t1", 2, 4)] },
      { skillId: "build", verdicts: [run("build", "with", "t1", 4, 1), run("build", "without", "t1", 2, 3)] },
    ]);

  it("names the best pick with its lift, the next skill's lift and the runs each side", () => {
    const v = jobVerdict(two(), 2, [{ skillId: "kit", changed: false }, { skillId: "build", changed: false }]);
    expect(v.state).toBe("best");
    expect(verdictWords(v, name)).toEqual({
      headline: "Best pick: kit",
      why: "+50 points, against +40 for build. Each skill is scored by its own checks, with it and without it, on the same input, at least 1 run each side.",
    });
  });

  it("says the rank may be old when a ranked skill changed after its proof, even the second one", () => {
    const v = jobVerdict(two(), 2, [{ skillId: "kit", changed: false }, { skillId: "build", changed: true, files: ["SKILL.md"] }]);
    expect(v.state).toBe("changed");
    expect(verdictWords(v, name)).toEqual({
      headline: "This rank may be old",
      why: "build changed after its proof, so its +40 points may no longer hold. Prove it again in Claude before you choose.",
    });
  });

  it("a change that could not be checked does not claim a change", () => {
    expect(jobVerdict(two(), 2, [{ skillId: "kit", changed: null, notChecked: "x" }]).state).toBe("best");
  });

  it("with one claimant there is nothing to rank, and it says so", () => {
    const v = jobVerdict(rankJob([{ skillId: "tone", verdicts: [run("tone", "with", "t1", 3, 0), run("tone", "without", "t1", 1, 2)] }]), 1, []);
    expect(verdictWords(v, name)).toEqual({
      headline: "Not enough proof to choose yet",
      why: "Only 1 skill claims this job, so there is nothing to rank. A second skill needs proof on the same input before Rerunix can choose.",
    });
  });

  it("a tie names every skill that shares first place", () => {
    const r = rankJob([
      { skillId: "a", verdicts: [run("a", "with", "t1", 4, 0), run("a", "without", "t1", 2, 2)] },
      { skillId: "b", verdicts: [run("b", "with", "t1", 4, 0), run("b", "without", "t1", 2, 2)] },
    ]);
    expect(verdictWords(jobVerdict(r, 2, []), name).headline).toBe("Best pick: a and b, tied");
  });

  it("every ranked row shows its own checks with and without it, and the runs behind them", () => {
    const r = two();
    if (r.state !== "ranked") throw new Error("expected a ranking");
    expect(liftLine(r.ranks[0])).toBe("+50 points · its checks: 5 of 6 passed with it, 2 of 6 without it · 1 run each side");
  });
});

describe("whether a ranked skill changed since its proof", () => {
  it("compares the newest fair run with it on the ranked task to the folder now", () => {
    const vs = [run("kit", "with", "t1", 5, 1, folder("old"), "2026-01-01T00:00:00Z"), run("kit", "with", "t1", 5, 1, folder("new"), "2026-02-01T00:00:00Z")];
    expect(rankChange("kit", vs, "t1", folder("new"))).toEqual({ skillId: "kit", changed: false });
    expect(rankChange("kit", vs, "t1", folder("newer"))).toEqual({ skillId: "kit", changed: true, files: ["SKILL.md"] });
  });

  it("says not checked when the proof kept no record of the files", () => {
    expect(rankChange("kit", [run("kit", "with", "t1", 5, 1)], "t1", folder("x"))).toMatchObject({ changed: null, notChecked: expect.stringMatching(/older Rerunix/) });
  });
});

describe("the connector's get_job carries the same verdict as the screen", () => {
  it("best pick on unchanged skills, then the rank may be old once a skill file changes", async () => {
    const { scan, writeScan } = await import("../src/core/scan");
    const { saveRuns } = await import("../src/core/runs");
    const { folderRecord } = await import("../src/core/history");
    const { resolveSkillPath } = await import("../src/core/paths");
    const { callTool } = await import("../src/mcp/tools");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-verdict-"));
    fs.cpSync(path.join(__dirname, "fixtures", "repo", ".claude"), path.join(root, ".claude"), { recursive: true });
    const result = scan(root);
    writeScan(result, root);
    const job = result.jobs.find((j) => j.claims.length >= 2);
    if (!job) throw new Error("the sample repo needs a job two skills claim");
    const [a, b] = job.claims.map((c) => c.skillId);
    const dirOf = (id: string) => path.dirname(resolveSkillPath(result.skills.find((s) => s.id === id)!.path, root));
    saveRuns(a, [run(a, "with", "t1", 3, 1, folderRecord(dirOf(a))), run(a, "without", "t1", 1, 3)], root);
    saveRuns(b, [run(b, "with", "t1", 4, 0, folderRecord(dirOf(b))), run(b, "without", "t1", 1, 3)], root);
    const get = () => (callTool("get_job", { id: job.id }, "real", root) as { data: { verdict: { state: string; headline: string } } }).data.verdict;
    const nameOf = (id: string) => result.skills.find((s) => s.id === id)!.name;
    expect(get()).toMatchObject({ state: "best", headline: `Best pick: ${nameOf(b)}` });
    fs.appendFileSync(path.join(dirOf(b), "SKILL.md"), "\nOne more line.\n");
    expect(get()).toMatchObject({ state: "changed", headline: "This rank may be old" });
  });
});
