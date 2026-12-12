/**
 * What proving a job would run and cost, before anything runs. It starts nothing: a proof runs only where the person
 * sends it, in the Code tab or in the app, after they confirm there. Token figures come from runs that reported their
 * cost, or from the sample's own figures; a side with neither has no estimate, and says why.
 */
import { findJob, findSkill, type Snapshot } from "./data";
import { resolveSkillPath, repoRoot } from "./paths";
import { readRuns } from "./runs";
import { firstPrompt } from "./stage";

export interface ProofSide {
  skillId: string | null;
  name: string;
  /** Tokens for one run of this side, or null when no run here has reported its cost yet. */
  perRun: number | null;
}

export interface ProofPlan {
  jobId: string;
  title: string;
  /** The same input for every side, so their runs are compared with each other. */
  prompt: string | null;
  sides: ProofSide[];
  runsPerSide: number;
  runs: number;
  /** The sum over every run, only when every side has an estimate. */
  total: number | null;
  /** Commands to run in the Code tab. Each prints the command that spends tokens; none of them spends any. */
  commands: string[];
  runsNothing: true;
}

const avgTokens = (costs: { tokens: Record<string, number> }[]) =>
  costs.length ? Math.round(costs.reduce((s, c) => s + Object.values(c.tokens).reduce((a, b) => a + b, 0), 0) / costs.length) : null;

const quote = (s: string) => `"${s.replace(/(["\\$`])/g, "\\$1")}"`;

export function proofPlan(s: Snapshot, jobId: string, root = repoRoot()): ProofPlan | null {
  const job = findJob(s, jobId);
  if (!job || !job.claims.length) return null;
  const name = (id: string) => findSkill(s, id)?.name ?? id;
  let prompt: string | null = job.sampleInput.trim() || null;
  let sides: ProofSide[];
  let runsPerSide = 1;
  if (s.mode !== "real") {
    const per = (id: string | null) => job.estimate?.perSide.find((p) => p.skillId === id)?.perRun ?? null;
    runsPerSide = job.estimate?.runsPerSide ?? 1;
    sides = [...job.claims.map((c) => ({ skillId: c.skillId, name: name(c.skillId), perRun: per(c.skillId) })), { skillId: null, name: "No skill", perRun: per(null) }];
  } else {
    const staged = job.claims.flatMap((c) => readRuns(c.skillId, root).filter((v) => v.source === "staged" && v.cost));
    sides = [
      ...job.claims.map((c) => ({ skillId: c.skillId, name: name(c.skillId), perRun: avgTokens(staged.filter((v) => v.skill === c.skillId && v.side === "with").map((v) => v.cost!)) })),
      { skillId: null, name: "No skill", perRun: avgTokens(staged.filter((v) => v.side === "without").map((v) => v.cost!)) },
    ];
    if (!prompt) {
      const first = findSkill(s, job.claims[0].skillId);
      prompt = first ? firstPrompt({ id: first.id, name: first.name, file: resolveSkillPath(first.path, root) }, root).trim() || null : null;
    }
  }
  const known = sides.every((x) => x.perRun !== null);
  return {
    jobId: job.id,
    title: job.title,
    prompt,
    sides,
    runsPerSide,
    runs: sides.length * runsPerSide,
    total: known ? sides.reduce((a, x) => a + x.perRun! * runsPerSide, 0) : null,
    commands: job.claims.map((c) => `npx rerunix evals export ${name(c.skillId)}${prompt ? ` --prompt ${quote(prompt)}` : ""}`),
    runsNothing: true,
  };
}
