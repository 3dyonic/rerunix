/**
 * The data behind every screen, the API and the MCP server, in three modes:
 * - empty: nothing scanned yet.
 * - real: the read-only scan of this repo and its sources. Runs and results wait for Phase 2.
 * - sample: one made-up repo through the whole flow, always labelled "Sample data".
 * Sample mode keeps an in-memory copy so rating and accepting a test work while the app runs.
 */
import fs from "node:fs";
import * as sample from "../../mock/sample";
import type {
  Anatomy,
  DataMode,
  Draft,
  GeneralScore,
  Impact,
  Job,
  Overview,
  Promises,
  RatingLoop,
  RatingValue,
  ObservedUse,
  RatingPair,
  Skill,
  Source,
  TestRunSummary,
} from "../api/schema";
import { readScan } from "./scan";
import { readLoops, writeLoop } from "./loops";
import { pretty, repoRoot, scanFile } from "./paths";

/** The origin label for skills no rule could place. */
export const NOT_GROUPED = "Not grouped";
/** "Other" and "Not grouped" always list last, whatever their size. */
const isLeftover = (label: string) => label === "Other" || label === NOT_GROUPED;

/** The group a skill shows under in Sources: its origin, else its maker, else "Not grouped". */
export function originLabel(sk: Skill): string {
  return sk.origin?.label ?? (sk.maker && sk.maker !== "Unknown" ? sk.maker : NOT_GROUPED);
}

export const PHASE_2 = "Rerunix does not run jobs on its own yet. Ask Claude to run a job with and without a skill, with the rate_job prompt, then rate the two results on the job's page.";

export interface Snapshot {
  mode: DataMode;
  sample: boolean;
  repo: string;
  lastScan: string | null;
  /** Folders the last scan did not read, with the reason. */
  skipped: { path: string; reason: string }[];
  sources: Source[];
  skills: Skill[];
  jobs: Job[];
  ratingLoops: RatingLoop[];
  promises: Promises[];
  /** Sample mode only. Real mode reads the sessions per skill (src/core/real-use.ts). */
  observed: ObservedUse[];
  testRuns: TestRunSummary[];
  impact: Impact | null;
  anatomies: Anatomy[];
  drafts: Draft[];
}

type SampleState = Omit<Snapshot, "mode" | "sample">;

const g = globalThis as unknown as { __rerunixSample?: SampleState };

function freshSample(): SampleState {
  return structuredClone({
    repo: sample.SAMPLE_REPO,
    lastScan: sample.SAMPLE_SCAN,
    skipped: [],
    sources: sample.sources,
    skills: sample.skills,
    jobs: sample.jobs,
    ratingLoops: sample.ratingLoops,
    promises: sample.promises,
    observed: sample.observed,
    testRuns: sample.testRuns,
    impact: sample.impact,
    anatomies: sample.anatomies,
    drafts: sample.drafts,
  });
}

function sampleState(): SampleState {
  if (!g.__rerunixSample) g.__rerunixSample = freshSample();
  return g.__rerunixSample;
}

/** Starts the sample over, as if nothing had been rated. */
export function resetSample(): void {
  g.__rerunixSample = freshSample();
}

/**
 * The made-up repo is for this project's own checks, which walk every screen with it. A person using
 * the app cannot turn it on: it shows only when the checks set RERUNIX_DEV_SAMPLE.
 */
export const devSample = () => process.env.RERUNIX_DEV_SAMPLE === "1";

/** The mode when nobody chose one: empty until the first scan, then real. */
export function defaultMode(root = repoRoot()): DataMode {
  const env = process.env.RERUNIX_DATA;
  if (env === "empty" || env === "real") return env;
  if (devSample() && env === "sample") return env;
  return fs.existsSync(scanFile(root)) ? "real" : "empty";
}

export function snapshot(mode: DataMode, root = repoRoot()): Snapshot {
  if (mode === "sample") return { mode, sample: true, ...sampleState() };
  const scan = mode === "real" ? readScan(root) : null;
  const base = {
    mode,
    sample: false,
    repo: pretty(root),
    lastScan: scan?.scannedAt ?? null,
    skipped: scan?.skipped ?? [],
    ratingLoops: [],
    promises: [],
    observed: [],
    testRuns: [],
    impact: null,
    anatomies: [],
    drafts: [],
  };
  if (!scan) {
    return {
      ...base,
      mode: "empty",
      sources: [{ id: "repo", kind: "repo", label: "This repo", path: pretty(root), builtIn: true, skillCount: 0 }],
      skills: [],
      jobs: [],
    };
  }
  // Pairs your Claude recorded with record_pair: they put a job in "needs your rating".
  const ratingLoops = readLoops(root).map(scoreLoop);
  const jobs = scan.jobs.map((j) => {
    const loop = ratingLoops.find((l) => l.jobId === j.id);
    if (!loop) return j;
    const pending = loop.pairs.filter((p) => !p.done).length;
    return { ...j, pendingRatings: pending, state: pending > 0 ? ("needs-rating" as const) : j.state };
  });
  return { ...base, ratingLoops, sources: scan.sources, skills: scan.skills, jobs };
}

export function overview(s: Snapshot): Overview {
  const sources = new Map<string, number>();
  for (const sk of s.skills) {
    const o = originLabel(sk);
    sources.set(o, (sources.get(o) ?? 0) + 1);
  }
  return {
    mode: s.mode,
    repo: s.repo,
    lastScan: s.lastScan,
    counts: {
      jobs: s.jobs.length,
      skills: s.skills.length,
      shared: s.jobs.filter((j) => j.claims.length > 1).length,
      proven: s.jobs.filter((j) => j.state === "proven").length,
    },
    tokens: s.skills.reduce((n, sk) => n + sk.tokens, 0),
    sources: [...sources].map(([label, count]) => ({ label, count })).sort((a, b) => Number(isLeftover(a.label)) - Number(isLeftover(b.label)) || b.count - a.count),
  };
}

export const findSkill = (s: Snapshot, id: string) => s.skills.find((k) => k.id === id) ?? null;
export const findJob = (s: Snapshot, id: string) => s.jobs.find((j) => j.id === id) ?? null;
export const findLoop = (s: Snapshot, jobId: string) => s.ratingLoops.find((l) => l.jobId === jobId) ?? null;
export const jobsForSkill = (s: Snapshot, skillId: string) =>
  s.jobs.filter((j) => j.claims.some((c) => c.skillId === skillId));

/* ---------- The rating loop: points and the general score ---------- */

export const POINTS: Record<RatingValue, number> = { met: 1, partly: 0.5, "not-met": 0 };

/**
 * Recomputes each skill's general score from the rated pairs.
 * Human points = the average, over that skill's rated pairs, of the points per side.
 * General score = (script passed + human points) ÷ (script tests + human criteria).
 */
export function scoreLoop(loop: RatingLoop): RatingLoop {
  const scores = loop.scores.map((sc): GeneralScore => {
    const done = loop.pairs.filter((p) => p.skillId === sc.skillId && p.done);
    const avg = (side: "skill" | "none") =>
      done.length === 0
        ? 0
        : done.reduce(
            (sum, p) => sum + Object.values(p.answers).reduce((n, a) => n + (a[side] ? POINTS[a[side]!] : 0), 0),
            0,
          ) / done.length;
    // Script part: the lines a script checked on each recorded pair. A line passes on a side when no item breaks it.
    const checked = loop.pairs.filter((p) => p.skillId === sc.skillId && p.lineChecks?.length);
    // A check that no side has broken in any pair tells the sides apart in none. It is left out of the score and listed.
    const checkKey = (c: { lineId: string; kind?: string }) => `${c.lineId}:${c.kind ?? ""}`;
    const fails = (x: { broken: string[]; pass?: boolean }) => (x.pass === undefined ? x.broken.length > 0 : !x.pass);
    const seen = new Map<string, { lineId: string; n: number; text: string; pairs: number; broken: boolean }>();
    for (const p of checked) {
      for (const c of p.lineChecks!) {
        const row = seen.get(checkKey(c)) ?? { lineId: c.lineId, n: c.n, text: c.text, pairs: 0, broken: false };
        seen.set(checkKey(c), { ...row, pairs: row.pairs + 1, broken: row.broken || fails(c.withSkill) || fails(c.noSkill) });
      }
    }
    const noSignal = [...seen.entries()].filter(([, r]) => !r.broken).map(([, r]) => r).map(({ lineId, n, text, pairs }) => ({ lineId, n, text, pairs }));
    const quiet = new Set([...seen.entries()].filter(([, r]) => !r.broken).map(([k]) => k));
    const counted = (p: RatingPair) => p.lineChecks!.filter((c) => !quiet.has(checkKey(c)));
    const scriptTotal = checked.length ? Math.max(...checked.map((p) => counted(p).length)) : sc.withSkill.scriptTotal;
    const passed = (side: "withSkill" | "noSkill") =>
      checked.length ? checked.reduce((n, p) => n + counted(p).filter((c) => !fails(c[side])).length, 0) / checked.length : sc[side].scriptPassed;
    const withSkill = { ...sc.withSkill, scriptTotal, scriptPassed: passed("withSkill"), humanPoints: avg("skill") };
    const noSkill = { ...sc.noSkill, scriptTotal, scriptPassed: passed("noSkill"), humanPoints: avg("none") };
    const raters = done.length > 0 ? 1 : 0;
    const general = (p: typeof withSkill) => (p.scriptPassed + p.humanPoints) / (p.scriptTotal + p.humanTotal);
    const verdict: GeneralScore["verdict"] =
      raters === 0 ? "scripts-only" : general(withSkill) > general(noSkill) ? "helps" : "no-benefit";
    const scriptsOnly = checked.length && scriptTotal ? { withSkill: withSkill.scriptPassed / scriptTotal, noSkill: noSkill.scriptPassed / scriptTotal } : sc.scriptsOnly;
    return { ...sc, scriptTests: checked.length ? scriptTotal : sc.scriptTests, withSkill, noSkill, scriptsOnly, raters, verdict, ...(noSignal.length ? { noSignal } : {}) };
  });
  return { ...loop, scores };
}

export function generalScore(part: GeneralScore["withSkill"]): number {
  return (part.scriptPassed + part.humanPoints) / (part.scriptTotal + part.humanTotal);
}

export type ActionResult = { ok: true } | { ok: false; status: number; message: string };

const notSample: ActionResult = { ok: false, status: 501, message: PHASE_2 };

export function ratePair(
  mode: DataMode,
  jobId: string,
  pairId: string,
  criterionId: string,
  side: "skill" | "none",
  value: RatingValue,
  root = repoRoot(),
): ActionResult {
  if (mode === "empty") return notSample;
  const loops = mode === "sample" ? sampleState().ratingLoops : readLoops(root);
  const loop = loops.find((l) => l.jobId === jobId);
  const pair = loop?.pairs.find((p) => p.id === pairId);
  if (!loop || !pair) return { ok: false, status: 404, message: "No such pair to rate." };
  if (!pair.criteria.some((c) => c.id === criterionId)) return { ok: false, status: 400, message: "No such criterion." };
  pair.answers[criterionId] = { ...pair.answers[criterionId], [side]: value };
  if (mode === "real") writeLoop(root, loop);
  return { ok: true };
}

export function finishPair(mode: DataMode, jobId: string, pairId: string, root = repoRoot()): ActionResult {
  if (mode === "empty") return notSample;
  const loops = mode === "sample" ? sampleState().ratingLoops : readLoops(root);
  const i = loops.findIndex((l) => l.jobId === jobId);
  const pair = loops[i]?.pairs.find((p) => p.id === pairId);
  if (!pair) return { ok: false, status: 404, message: "No such pair to rate." };
  const complete = pair.criteria.every((c) => pair.answers[c.id]?.skill && pair.answers[c.id]?.none);
  if (!complete) return { ok: false, status: 400, message: "Rate both sides on every line first." };
  pair.done = true;
  loops[i] = scoreLoop(loops[i]);
  if (mode === "real") {
    writeLoop(root, loops[i]);
    return { ok: true };
  }
  const st = sampleState();
  const job = st.jobs.find((j) => j.id === jobId);
  if (job) {
    job.pendingRatings = st.ratingLoops[i].pairs.filter((p) => !p.done).length;
    if (job.pendingRatings === 0 && job.state === "needs-rating") job.state = "proven";
  }
  return { ok: true };
}

export function acceptTest(mode: DataMode, jobId: string, disagreementId: string): ActionResult {
  if (mode !== "sample") return notSample;
  const loop = sampleState().ratingLoops.find((l) => l.jobId === jobId);
  const d = loop?.disagreements.find((x) => x.id === disagreementId);
  if (!d) return { ok: false, status: 404, message: "No such disagreement." };
  d.accepted = true;
  return { ok: true };
}
