/**
 * Prove on request: the card shows what a proof would run and cost, and where to send it. Nothing runs from the card,
 * from the tool behind it, or from saying no: no file is written and no run is staged.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { snapshot } from "../src/core/data";
import { proofPlan } from "../src/core/proof-plan";
import { scan, writeScan } from "../src/core/scan";
import { saveRuns } from "../src/core/runs";
import { cardHtml } from "../src/mcp/card";
import { cardAnswer, toolAnswer } from "../src/mcp/answer";
import { proveAsk, proveView } from "../src/mcp/card-views";

const FIXTURES = path.join(__dirname, "fixtures");

/** Every file under .rerunix/, with its contents, to show a call changed nothing. */
const files = (root: string) => {
  const dir = path.join(root, ".rerunix");
  if (!fs.existsSync(dir)) return {};
  return Object.fromEntries(
    (fs.readdirSync(dir, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(dir, f)).isFile()).map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")]),
  );
};

describe("the proof plan from sample data", () => {
  const s = snapshot("sample");
  const job = s.jobs.find((j) => j.estimate && j.claims.length >= 2)!;

  it("lists each skill and a run with no skill on the same input, with the sample's own token figures", () => {
    const p = proofPlan(s, job.id)!;
    expect(p.prompt).toBe(job.sampleInput);
    expect(p.sides.map((x) => x.skillId)).toEqual([...job.claims.map((c) => c.skillId), null]);
    expect(p.sides.map((x) => x.perRun)).toEqual(p.sides.map((x) => job.estimate!.perSide.find((q) => q.skillId === x.skillId)!.perRun));
    expect(p.total).toBe(job.estimate!.perSide.reduce((a, q) => a + q.total, 0));
    expect(p.runs).toBe(job.estimate!.runs);
    expect(p.runsNothing).toBe(true);
    expect(p.commands).toEqual(job.claims.map((c) => expect.stringMatching(new RegExp(`^npx rerunix evals export ${s.skills.find((k) => k.id === c.skillId)!.name} --prompt "`))));
  });

  it("the card says the cost, where to send it, and that nothing has run", () => {
    const v = proveView(proofPlan(s, job.id)!, null);
    expect(v.title).toBe(`Prove ${job.title}`);
    expect(v.meta).toBe(`Same input for all: ${job.sampleInput}`);
    expect(v.total?.sub).toBe(`for ${job.estimate!.runs} runs, on your own Claude plan`);
    expect(v.handoff?.where).toBe("Yes, run it");
    expect(v.handoff?.ask).toMatch(/^Yes, run the proof of /);
    expect(v.appLabel).toBe("Run compare in the app");
    expect(v.decline).toBe("Nothing ran. Ask again whenever you want to prove it.");
    expect(v.text.split("\n")[0]).toMatch(/Waiting for your yes\. Nothing has run\.$/);
  });
});

describe("on a real repo", () => {
  const env = { ...process.env };
  let repo = "";
  beforeEach(() => {
    repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "rx-prove-")));
    fs.cpSync(path.join(FIXTURES, "repo"), repo, { recursive: true, filter: (f) => !f.includes(".rerunix") });
    Object.assign(process.env, { RERUNIX_CLAUDE_HOME: "off", RERUNIX_ROOT: repo });
    writeScan(scan(repo), repo);
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it("with no run that reported its cost, gives no total and says why, rather than a guess", () => {
    const s = snapshot("real", repo);
    const job = s.jobs[0];
    const p = proofPlan(s, job.id, repo)!;
    expect(p.sides.every((x) => x.perRun === null)).toBe(true);
    expect(p.total).toBeNull();
    const v = proveView(p, null);
    expect(v.total).toBeUndefined();
    expect(v.notChecked[0]).toMatch(/^Token estimate for .+: no run here has reported its cost yet, so there is no total\./);
  });

  it("takes each side's tokens from the staged runs that reported their cost", () => {
    const s = snapshot("real", repo);
    const job = s.jobs[0];
    const id = job.claims[0].skillId;
    const cost = (t: number) => ({ usd: 0.1, tokens: { input: t, cacheWrite: 0, cacheRead: 0, output: 0 } });
    const run = (side: "with" | "without", t: number, n: number) => ({ skill: id, runId: `${id}-${side}-${n}`, case: "t1", source: "staged", side, loaded: side === "with", fair: true, window: { fromLine: 0, events: 1 }, lines: [], output: null, outputTests: [], claims: [], doneSaid: [], cleanOutput: "no output", honest: null, totals: { passed: 1, failed: 0, notRun: 0 }, notRun: [], cost: cost(t) });
    saveRuns(id, [run("with", 6000, 1), run("with", 8000, 2), run("without", 5000, 1)] as never, repo);
    const p = proofPlan(snapshot("real", repo), job.id, repo)!;
    expect(p.sides.find((x) => x.skillId === id)!.perRun).toBe(7000);
    expect(p.sides.find((x) => x.skillId === null)!.perRun).toBe(5000);
  });

  it("asking for the plan, opening its card and saying no write nothing and stage no run", () => {
    const s = snapshot("real", repo);
    const before = files(repo);
    const a = toolAnswer("estimate_job", { id: s.jobs[0].id }, "real", repo) as { structuredContent?: { card: { view: string } } };
    expect(a.structuredContent?.card.view).toBe("prove");
    cardAnswer("prove", s.jobs[0].id, "real", repo);
    expect(files(repo)).toEqual(before);
    expect(fs.existsSync(path.join(repo, ".rerunix", "stage"))).toBe(false);
  });
});

describe("the card's buttons", () => {
  // The card's script, cut into the part each button runs.
  const html = cardHtml();
  const handler = (label: string) => {
    const at = html.indexOf(label);
    expect(at).toBeGreaterThan(0);
    return html.slice(at, html.indexOf("}));", at));
  };

  it("Not now and the Code tab hand-off call no tool and open nothing", () => {
    for (const label of ['button("Not now"', "button(v.handoff.where"]) {
      const body = handler(label);
      expect(body).not.toMatch(/callServerTool|openLink|sendMessage|fetch\(/);
    }
  });
});

describe("proving in chat", () => {
  const plan = {
    jobId: "write-docs", title: "Write docs", prompt: "Write a README for a tiny CLI",
    sides: [{ name: "docx", skillId: "docx", perRun: null }, { name: "No skill", skillId: null, perRun: null }],
    runsPerSide: 1, runs: 2, total: null, commands: ["npx rerunix evals export docx"], runsNothing: true as const,
  };

  it("in chat, Yes asks Claude to do the job twice and save each pair for the person to rate, with no command", () => {
    const { ask } = proveAsk(plan as never, true);
    expect(ask).toMatch(/^Yes, prove Write docs now, here in chat/);
    expect(ask).toContain("record_pair (job write-docs)");
    expect(ask).toContain("Write a README for a tiny CLI");
    expect(ask).toContain("Do not rate them yourself");
    expect(ask).not.toMatch(/npx|terminal/);
    const v = proveView(plan as never, null, true);
    expect(v.handoff?.steps).toEqual([]);
  });

  it("in Claude Code, Yes still runs the eval commands", () => {
    expect(proveAsk(plan as never, false).ask).toContain("npx rerunix evals export docx");
  });
});
