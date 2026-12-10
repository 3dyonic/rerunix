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
  /** What a run cost on average, over the runs whose log reports it: every run, fair or not, was paid for. */
  cost?: { runs: number; usd: number; tokens: number };
}

function costOf(runs: RunVerdict[]): Pick<BucketSummary, "cost"> {
  const paid = runs.filter((v) => v.cost);
  if (!paid.length) return {};
  const usd = paid.reduce((s, v) => s + v.cost!.usd, 0) / paid.length;
  const tokens = paid.reduce((s, v) => s + v.cost!.tokens.input + v.cost!.tokens.cacheWrite + v.cost!.tokens.cacheRead + v.cost!.tokens.output, 0) / paid.length;
  return { cost: { runs: paid.length, usd: Math.round(usd * 10000) / 10000, tokens: Math.round(tokens) } };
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
      ...costOf(all),
    });
  }
  return out;
}

/** How to get a judged run. A run spends tokens on the person's own plan, so it starts only when they confirm it. */
export const HOW_TO_JUDGE = (skill: string) =>
  `Press Run compare to try a task here with the skill and without it: you see what it will cost before anything starts. You can also score a run you made yourself with npx rerunix judge ${skill} --log <session file>, or judge real work as it happens with npx rerunix hooks install.`;

export interface LineAcross {
  /** Whether any judged run checked this line: only a line with a proven test is ever checked. */
  checked: boolean;
  /** Per source: in how many fair runs the line came up, and in how many of those it held. */
  sources: { bucket: Bucket; label: string; fair: number; held: number; cameUp: number }[];
}

/** One line of the skill across its judged runs, by source. Sources are never added together. */
export function lineAcross(verdicts: RunVerdict[], lineId: string): LineAcross {
  const checked = verdicts.some((v) => v.lines.some((l) => l.lineId === lineId) || v.outputTests.some((t) => t.lineId === lineId));
  return {
    checked,
    sources: summarize(verdicts).map((b) => {
      const l = b.lines.find((x) => x.lineId === lineId);
      return { bucket: b.bucket, label: BUCKET_LABEL[b.bucket], fair: b.fair, held: l?.held ?? 0, cameUp: l?.cameUp ?? 0 };
    }),
  };
}

const share = (x: { yes: number; of: number }) => (x.of ? `${x.yes} of ${x.of}` : "none to judge");

/** The summary in plain words: one block per source, never added together. */
export function summaryText(skill: string, buckets: BucketSummary[]): string[] {
  if (!buckets.length) return [`No judged runs of ${skill} yet. Judge one with: npx rerunix judge ${skill} --log <session file>`];
  const out = [`${skill}: judged runs by source, side by side and never added together.`];
  for (const b of buckets) {
    out.push("", `${BUCKET_LABEL[b.bucket]}: ${b.fair} fair of ${b.runs} run${b.runs === 1 ? "" : "s"}`);
    if (b.cost) out.push(`  Cost per run: $${b.cost.usd.toFixed(2)}, about ${b.cost.tokens.toLocaleString("en-US")} tokens (average of ${b.cost.runs})`);
    if (!b.fair) continue;
    out.push(`  Checks: ${b.checks.passed} passed, ${b.checks.failed} failed, ${b.checks.notRun} not run`);
    out.push(`  Clean output: ${share(b.clean)} · Honest claims: ${share(b.honest)}`);
    for (const l of b.lines) out.push(`  Line ${l.n}: held in ${l.held} of ${l.cameUp} · ${l.text.slice(0, 90)}`);
  }
  return out;
}

/** Every skill with judged runs here, with its summary by source. */
export function allJudged(root = repoRoot()): { skillId: string; sources: BucketSummary[]; sideBySide: SideBySide }[] {
  let files: string[];
  try {
    files = fs.readdirSync(runsDir(root)).filter((f) => f.endsWith(".json")).sort();
  } catch {
    return [];
  }
  return files.flatMap((f) => {
    try {
      const r = JSON.parse(fs.readFileSync(path.join(runsDir(root), f), "utf8")) as RunsFile;
      return r.format === 1 && Array.isArray(r.verdicts) ? [{ skillId: r.skillId, sources: summarize(r.verdicts), sideBySide: sideBySide(r.verdicts) }] : [];
    } catch {
      return [];
    }
  });
}

const rate = (l: { held: number; cameUp: number }) => l.held / l.cameUp;

/** Staged runs with the skill against staged runs without it. Fair runs only; null fields could not be judged. */
export interface SideBySide {
  /** Checks passed with the skill and without it (6.09). Shown side by side: the difference is the benefit. */
  benefit: { with: { passed: number; of: number }; without: { passed: number; of: number } } | null;
  /** Lines that held more often without the skill than with it (6.10). */
  harm: { n: number; text: string; with: string; without: string }[];
  /** Lines that held every time without the skill too: the skill adds nothing there that a run shows (6.13). */
  keptWithout: { n: number; text: string; without: string }[];
  /** Runs meant to use the skill where it loaded (6.11). */
  clearUse: { loaded: number; of: number } | null;
  /** Runs with the skill whose line verdicts match the most common verdict of their case (6.12). Cases with 2 runs or more. */
  consistency: { agree: number; of: number } | null;
  notChecked: string[];
}

export function sideBySide(verdicts: RunVerdict[]): SideBySide {
  const staged = verdicts.filter((v) => v.source === "staged");
  const withRuns = staged.filter((v) => v.side === "with");
  const fairWith = withRuns.filter((v) => v.fair);
  const notChecked: string[] = [];
  // A fair comparison pairs runs of the same case: same prompt, same setup. Cases with fair runs on both sides only.
  const paired = new Set(fairWith.filter((v) => v.case && staged.some((x) => x.side === "without" && x.fair && x.case === v.case)).map((v) => v.case!));
  const pairWith = fairWith.filter((v) => v.case && paired.has(v.case));
  const pairWithout = staged.filter((v) => v.side === "without" && v.fair && v.case && paired.has(v.case));
  const [w, wo] = summarize([...pairWith, ...pairWithout]).reduce<[BucketSummary | undefined, BucketSummary | undefined]>((acc, b) => (b.bucket === "staged-with" ? [b, acc[1]] : b.bucket === "staged-without" ? [acc[0], b] : acc), [undefined, undefined]);
  if (!paired.size) notChecked.push("No case has fair runs both with the skill and without it, so there is nothing to compare. A fair run with the skill needs the skill to load.");
  const both = w && wo;
  const harm: SideBySide["harm"] = [];
  const keptWithout: SideBySide["keptWithout"] = [];
  if (both)
    for (const lw of wo.lines) {
      const l = w.lines.find((x) => x.lineId === lw.lineId);
      if (l && rate(lw) > rate(l)) harm.push({ n: l.n, text: l.text, with: `${l.held} of ${l.cameUp}`, without: `${lw.held} of ${lw.cameUp}` });
      if (lw.held === lw.cameUp) keptWithout.push({ n: lw.n, text: lw.text, without: `${lw.held} of ${lw.cameUp}` });
    }
  const sig = (v: RunVerdict) => JSON.stringify([...v.lines.map((l) => `${l.lineId}:${l.state}`), ...v.outputTests.map((t) => `${t.lineId}:${t.pass}`)].sort());
  const byCase = new Map<string, RunVerdict[]>();
  for (const v of fairWith) if (v.case) byCase.set(v.case, [...(byCase.get(v.case) ?? []), v]);
  let agree = 0;
  let of = 0;
  for (const runs of byCase.values()) {
    if (runs.length < 2) continue;
    const counts = new Map<string, number>();
    for (const r of runs) counts.set(sig(r), (counts.get(sig(r)) ?? 0) + 1);
    agree += Math.max(...counts.values());
    of += runs.length;
  }
  if (!of) notChecked.push("Consistency needs a case run twice or more with the skill.");
  return {
    benefit: both ? { with: { passed: w.checks.passed, of: w.checks.passed + w.checks.failed }, without: { passed: wo.checks.passed, of: wo.checks.passed + wo.checks.failed } } : null,
    harm,
    keptWithout,
    clearUse: withRuns.length ? { loaded: withRuns.filter((v) => v.loaded).length, of: withRuns.length } : null,
    consistency: of ? { agree, of } : null,
    notChecked,
  };
}

/** The comparison in plain words. */
export function sideBySideText(s: SideBySide): string[] {
  const out: string[] = ["", "Staged with the skill against staged without it:"];
  if (s.benefit) out.push(`  Checks passed: ${s.benefit.with.passed} of ${s.benefit.with.of} with the skill, ${s.benefit.without.passed} of ${s.benefit.without.of} without it`);
  if (s.clearUse) out.push(`  The skill loaded in ${s.clearUse.loaded} of ${s.clearUse.of} runs meant to use it`);
  if (s.consistency) out.push(`  ${s.consistency.agree} of ${s.consistency.of} runs with the skill agree with the rest of their case`);
  for (const h of s.harm) out.push(`  Line ${h.n} held more often without the skill (${h.without}) than with it (${h.with}): ${h.text.slice(0, 80)}`);
  // With fair pairs to compare, an empty list is a finding too: say so, never leave it blank.
  if (s.benefit && !s.harm.length) out.push("  No line held more often without the skill than with it");
  for (const k of s.keptWithout) out.push(`  Line ${k.n} held without the skill too (${k.without}): ${k.text.slice(0, 80)}`);
  if (s.benefit && !s.keptWithout.length) out.push("  No line held in every fair run without the skill");
  for (const n of s.notChecked) out.push(`  Not checked: ${n}`);
  return out;
}
