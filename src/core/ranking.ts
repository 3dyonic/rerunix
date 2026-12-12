/**
 * Ranking the skills that claim one job. A skill has proof when it has fair runs with it and without it on the
 * same task (the same prompt). Skills are ranked only on a task that two or more of them ran, by their lift: how
 * many more of their own checks passed with the skill than without it, on that task. Every rank carries the runs,
 * checks and lines behind it. With fewer than two proven skills there is no ranking, only what is missing.
 */
import fs from "node:fs";
import path from "node:path";
import type { RunVerdict } from "./judge";
import { repoRoot } from "./paths";
import { readRuns } from "./runs";

export interface RankInput {
  skillId: string;
  verdicts: RunVerdict[];
}

export interface Rank {
  rank: number;
  skillId: string;
  /** Checks passed with the skill and without it, on the shared task. Fair runs only. */
  withSkill: { passed: number; of: number; runs: number };
  withoutSkill: { passed: number; of: number; runs: number };
  /** Percentage points: the share of checks passed with the skill, minus without it. */
  lift: number;
  /** Lines that held in every fair run with the skill, out of the lines that came up. */
  linesHeld: { held: number; of: number };
}

export type JobRanking =
  | { state: "ranked"; task: string; prompt: string | null; ranks: Rank[]; notRanked: { skillId: string; why: string }[] }
  | { state: "not-enough"; proven: number; needed: 2; missing: { skillId: string; why: string }[] };

const fairOn = (vs: RunVerdict[], side: RunVerdict["side"], task: string) => vs.filter((v) => v.source === "staged" && v.fair && v.side === side && v.case === task);

/** The tasks a skill has fair runs on, with it and without it. */
function provenTasks(vs: RunVerdict[]): Set<string> {
  const tasks = new Set<string>();
  for (const v of vs) if (v.case && fairOn(vs, "with", v.case).length && fairOn(vs, "without", v.case).length) tasks.add(v.case);
  return tasks;
}

const share = (s: { passed: number; of: number }) => (s.of ? s.passed / s.of : 0);

function sum(vs: RunVerdict[]) {
  return { passed: vs.reduce((n, v) => n + v.totals.passed, 0), of: vs.reduce((n, v) => n + v.totals.passed + v.totals.failed, 0), runs: vs.length };
}

function linesHeld(vs: RunVerdict[]) {
  const by = new Map<string, boolean>();
  for (const v of vs) for (const l of v.lines) if (l.state !== "did-not-come-up") by.set(l.lineId, (by.get(l.lineId) ?? true) && l.state === "followed");
  return { held: [...by.values()].filter(Boolean).length, of: by.size };
}

export function rankJob(inputs: RankInput[], promptOf: (task: string) => string | null = () => null): JobRanking {
  const tasks = new Map(inputs.map((i) => [i.skillId, provenTasks(i.verdicts)]));
  const proven = inputs.filter((i) => tasks.get(i.skillId)!.size);
  // The task most proven skills share; on a tie, the one with the most fair runs, then by name for the same answer each time.
  const count = new Map<string, { skills: number; runs: number }>();
  for (const i of proven)
    for (const t of tasks.get(i.skillId)!) {
      const c = count.get(t) ?? { skills: 0, runs: 0 };
      count.set(t, { skills: c.skills + 1, runs: c.runs + fairOn(i.verdicts, "with", t).length + fairOn(i.verdicts, "without", t).length });
    }
  const best = [...count].filter(([, c]) => c.skills >= 2).sort((a, b) => b[1].skills - a[1].skills || b[1].runs - a[1].runs || a[0].localeCompare(b[0]))[0];
  const whyMissing = (i: RankInput, task?: string): string =>
    !i.verdicts.some((v) => v.source === "staged")
      ? "No proof run yet."
      : !tasks.get(i.skillId)!.size
        ? "No task has fair runs both with it and without it yet."
        : `Its proof is on a different task${task ? " from the one the others share" : ""}.`;
  if (!best) {
    return {
      state: "not-enough",
      proven: proven.length,
      needed: 2,
      missing: inputs.filter((i) => !tasks.get(i.skillId)!.size || proven.length >= 2).map((i) => ({ skillId: i.skillId, why: whyMissing(i) })),
    };
  }
  const task = best[0];
  const scored = inputs
    .filter((i) => tasks.get(i.skillId)!.has(task))
    .map((i) => {
      const w = fairOn(i.verdicts, "with", task);
      const withSkill = sum(w);
      const withoutSkill = sum(fairOn(i.verdicts, "without", task));
      return { skillId: i.skillId, withSkill, withoutSkill, lift: Math.round((share(withSkill) - share(withoutSkill)) * 100), linesHeld: linesHeld(w) };
    })
    .sort((a, b) => b.lift - a.lift || a.skillId.localeCompare(b.skillId));
  // Equal lifts share a rank.
  const ranks: Rank[] = scored.map((s, k) => ({ ...s, rank: k && s.lift === scored[k - 1].lift ? 0 : k + 1 }));
  for (let k = 1; k < ranks.length; k++) if (!ranks[k].rank) ranks[k].rank = ranks[k - 1].rank;
  return {
    state: "ranked",
    task,
    prompt: promptOf(task),
    ranks,
    notRanked: inputs.filter((i) => !tasks.get(i.skillId)!.has(task)).map((i) => ({ skillId: i.skillId, why: whyMissing(i, task) })),
  };
}

/** The prompt a staged task ran with, from the stage records. */
export function stagedPrompt(task: string, root = repoRoot()): string | null {
  const dir = path.join(root, ".rerunix", "stage");
  try {
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as { case?: string; prompt?: string };
      if (j.case === task && typeof j.prompt === "string") return j.prompt;
    }
  } catch {
    // No stage records: the task is shown by its id.
  }
  return null;
}

/** The ranking for one job's claimants, read from this repo's judged runs. */
export function rankingFor(skillIds: string[], root = repoRoot()): JobRanking {
  return rankJob(
    skillIds.map((skillId) => ({ skillId, verdicts: readRuns(skillId, root) })),
    (t) => stagedPrompt(t, root),
  );
}

/** The ranking in plain words, for the connector and the CLI. */
export function rankingText(r: JobRanking): string[] {
  if (r.state === "not-enough") {
    const still = r.needed - r.proven;
    return [
      `Not enough proof to choose yet: ${r.proven} of the ${r.needed} skills a ranking needs have proof on the same task. ${still} more ${still === 1 ? "skill needs" : "skills need"} fair runs with and without it on a task another skill ran.`,
      ...r.missing.map((m) => `  ${m.skillId}: ${m.why}`),
    ];
  }
  return [
    `Ranked on one task${r.prompt ? `: "${r.prompt}"` : ` (${r.task})`}. Each skill is measured by its own proven tests, with it and without it. Fair runs only.`,
    ...r.ranks.map(
      (k) =>
        `  ${k.rank}. ${k.skillId}: ${k.lift >= 0 ? "+" : ""}${k.lift} points. Checks passed ${k.withSkill.passed} of ${k.withSkill.of} with it (${k.withSkill.runs} ${k.withSkill.runs === 1 ? "run" : "runs"}), ${k.withoutSkill.passed} of ${k.withoutSkill.of} without it (${k.withoutSkill.runs} ${k.withoutSkill.runs === 1 ? "run" : "runs"}). Lines held in every run: ${k.linesHeld.held} of ${k.linesHeld.of}.`,
    ),
    ...r.notRanked.map((m) => `  Not ranked, ${m.skillId}: ${m.why}`),
  ];
}
