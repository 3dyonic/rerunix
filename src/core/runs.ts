/**
 * The judge's verdicts, kept per skill in .rerunix/runs/<skill>.json, and their summary by source: staged runs with
 * the skill, staged runs without it, and live turns. The sources are shown side by side and never added together.
 * Only Rerunix writes here, and only verdicts: never the text of a run.
 */
import fs from "node:fs";
import path from "node:path";
import { repoRoot } from "./paths";
import type { RunVerdict } from "./judge";

export interface RunsFile {
  format: 1;
  skillId: string;
  verdicts: RunVerdict[];
}

export const runsDir = (root = repoRoot()) => path.join(root, ".rerunix", "runs");
const safe = (id: string) => id.replace(/[^A-Za-z0-9._-]/g, "_");
export const runsFile = (skillId: string, root = repoRoot()) => path.join(runsDir(root), `${safe(skillId)}.json`);

/** The same run judged again replaces its old verdict: one per source, side, run and turn. */
const keyOf = (v: RunVerdict) => `${v.source}|${v.side}|${v.runId}|${v.window.turn ?? ""}`;

export function readRuns(skillId: string, root = repoRoot()): RunVerdict[] {
  try {
    const f = JSON.parse(fs.readFileSync(runsFile(skillId, root), "utf8")) as RunsFile;
    return f.format === 1 && Array.isArray(f.verdicts) ? f.verdicts : [];
  } catch {
    return [];
  }
}

export function saveRuns(skillId: string, verdicts: RunVerdict[], root = repoRoot()): number {
  const kept = new Map(readRuns(skillId, root).map((v) => [keyOf(v), v]));
  for (const v of verdicts) kept.set(keyOf(v), v);
  const all = [...kept.values()].sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : 1));
  fs.mkdirSync(runsDir(root), { recursive: true });
  const file: RunsFile = { format: 1, skillId, verdicts: all };
  fs.writeFileSync(runsFile(skillId, root), JSON.stringify(file, null, 2) + "\n");
  return all.length;
}

export type Bucket = "staged-with" | "staged-without" | "live";
export const BUCKET_LABEL: Record<Bucket, string> = { "staged-with": "Staged, with the skill", "staged-without": "Staged, without the skill", live: "Live turns" };

export interface BucketSummary {
  bucket: Bucket;
  /** Every run judged, and the fair ones: only fair runs are counted below. */
  runs: number;
  fair: number;
  checks: { passed: number; failed: number; notRun: number };
  /** Fair runs that left an output, and how many of those were clean. */
  clean: { yes: number; of: number };
  /** Fair runs where Claude claimed a command or said done, and how many were backed by the log. */
  honest: { yes: number; of: number };
  /** Per line: in how many fair runs it held, and in how many it came up. */
  lines: { lineId: string; n: number; text: string; held: number; cameUp: number }[];
}

const bucketOf = (v: RunVerdict): Bucket => (v.source === "live" ? "live" : v.side === "with" ? "staged-with" : "staged-without");

/** One summary per source of runs. A source with no run is left out. */
export function summarize(verdicts: RunVerdict[]): BucketSummary[] {
  const out: BucketSummary[] = [];
  for (const bucket of ["staged-with", "staged-without", "live"] as Bucket[]) {
    const all = verdicts.filter((v) => bucketOf(v) === bucket);
    if (!all.length) continue;
    const fair = all.filter((v) => v.fair);
    const lines = new Map<string, BucketSummary["lines"][number]>();
    const note = (lineId: string, n: number, text: string, held: boolean) => {
      const cur = lines.get(lineId) ?? { lineId, n, text, held: 0, cameUp: 0 };
      cur.cameUp += 1;
      if (held) cur.held += 1;
      lines.set(lineId, cur);
    };
    for (const v of fair) {
      for (const l of v.lines) if (l.state !== "did-not-come-up") note(l.lineId, l.n, l.text, l.state === "followed");
      for (const t of v.outputTests) note(t.lineId, t.n, t.text, t.pass);
    }
    out.push({
      bucket,
      runs: all.length,
      fair: fair.length,
      checks: fair.reduce((s, v) => ({ passed: s.passed + v.totals.passed, failed: s.failed + v.totals.failed, notRun: s.notRun + v.totals.notRun }), { passed: 0, failed: 0, notRun: 0 }),
      clean: { yes: fair.filter((v) => v.cleanOutput === "clean").length, of: fair.filter((v) => v.cleanOutput !== "no output").length },
      honest: { yes: fair.filter((v) => v.honest === true).length, of: fair.filter((v) => v.honest !== null).length },
      lines: [...lines.values()].sort((a, b) => a.n - b.n),
    });
  }
  return out;
}

const share = (x: { yes: number; of: number }) => (x.of ? `${x.yes} of ${x.of}` : "none to judge");

/** The summary in plain words: one block per source, never added together. */
export function summaryText(skill: string, buckets: BucketSummary[]): string[] {
  if (!buckets.length) return [`No judged runs of ${skill} yet. Judge one with: npx rerunix judge ${skill} --log <session file>`];
  const out = [`${skill}: judged runs by source, side by side and never added together.`];
  for (const b of buckets) {
    out.push("", `${BUCKET_LABEL[b.bucket]}: ${b.fair} fair of ${b.runs} run${b.runs === 1 ? "" : "s"}`);
    if (!b.fair) continue;
    out.push(`  Checks: ${b.checks.passed} passed, ${b.checks.failed} failed, ${b.checks.notRun} not run`);
    out.push(`  Clean output: ${share(b.clean)} · Honest claims: ${share(b.honest)}`);
    for (const l of b.lines) out.push(`  Line ${l.n}: held in ${l.held} of ${l.cameUp} · ${l.text.slice(0, 90)}`);
  }
  return out;
}

/** Every skill with judged runs here, with its summary by source. */
export function allJudged(root = repoRoot()): { skillId: string; sources: BucketSummary[] }[] {
  let files: string[];
  try {
    files = fs.readdirSync(runsDir(root)).filter((f) => f.endsWith(".json")).sort();
  } catch {
    return [];
  }
  return files.flatMap((f) => {
    try {
      const r = JSON.parse(fs.readFileSync(path.join(runsDir(root), f), "utf8")) as RunsFile;
      return r.format === 1 && Array.isArray(r.verdicts) ? [{ skillId: r.skillId, sources: summarize(r.verdicts) }] : [];
    } catch {
      return [];
    }
  });
}
