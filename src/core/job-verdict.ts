/**
 * The verdict a job's ranking shows first: a best pick, a rank that may be old because a ranked skill changed
 * after its proof, or not enough proof to choose. Fixed rules over the ranking and the skill folders on disk.
 */
import type { RunVerdict } from "./judge";
import { folderChanges, folderRecord, type FolderRecord } from "./history";
import { repoRoot } from "./paths";
import { rankJob, stagedPrompt, type JobRanking, type Rank } from "./ranking";
import { readRuns } from "./runs";

/** Whether a ranked skill's folder changed since the newest fair run with it on the ranked task. */
export interface RankChange {
  skillId: string;
  /** True or false when both folder records are known; null otherwise, with the reason. */
  changed: boolean | null;
  files?: string[];
  notChecked?: string;
}

export function rankChange(skillId: string, verdicts: RunVerdict[], task: string, now: FolderRecord | null): RankChange {
  const proof = verdicts
    .filter((v) => v.source === "staged" && v.fair && v.side === "with" && v.case === task)
    .sort((a, b) => ((a.ranAt ?? "") < (b.ranAt ?? "") ? -1 : (a.ranAt ?? "") > (b.ranAt ?? "") ? 1 : a.runId < b.runId ? -1 : 1))
    .pop();
  if (!proof) return { skillId, changed: null, notChecked: "It has no fair run with it on this task." };
  if (!proof.folder) return { skillId, changed: null, notChecked: "Its proof was judged by an older Rerunix, which kept no record of the skill's files." };
  if (!now) return { skillId, changed: null, notChecked: "Its folder could not be read now." };
  if (proof.folder.hash === now.hash) return { skillId, changed: false };
  const c = folderChanges(proof.folder, now);
  return { skillId, changed: true, files: [...c.changed, ...c.added, ...c.removed] };
}

export type JobVerdict =
  | { state: "best"; picks: Rank[]; next: Rank | null; runs: number }
  | { state: "changed"; changed: { rank: Rank; files: string[] }[] }
  | { state: "not-enough"; claims: number; proven: number };

/** The verdict for a ranking, given which ranked skills changed since their proof. */
export function jobVerdict(ranking: JobRanking, claims: number, changes: RankChange[]): JobVerdict {
  if (ranking.state === "not-enough") return { state: "not-enough", claims, proven: ranking.proven };
  const changed = ranking.ranks.flatMap((rank) => {
    const c = changes.find((x) => x.skillId === rank.skillId);
    return c?.changed ? [{ rank, files: c.files ?? [] }] : [];
  });
  if (changed.length) return { state: "changed", changed };
  const picks = ranking.ranks.filter((r) => r.rank === 1);
  const next = ranking.ranks.find((r) => r.rank > 1) ?? null;
  return { state: "best", picks, next, runs: Math.min(...picks.map((p) => Math.min(p.withSkill.runs, p.withoutSkill.runs))) };
}

const pts = (n: number) => `${n >= 0 ? "+" : ""}${n} points`;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** The headline and the reason, in plain words. Names come from the caller, so the screen and the connector agree. */
export function verdictWords(v: JobVerdict, name: (skillId: string) => string): { headline: string; why: string } {
  if (v.state === "not-enough") {
    if (v.claims < 2)
      return {
        headline: "Not enough proof to choose yet",
        why: `Only ${v.claims} skill claims this job, so there is nothing to rank. A second skill needs proof on the same input before Rerunix can choose.`,
      };
    return {
      headline: "Not enough proof to choose yet",
      why: `${v.proven} of the 2 skills a ranking needs ${v.proven === 1 ? "has" : "have"} proof on the same input. Each skill needs fair runs with it and without it on an input another skill also ran.`,
    };
  }
  if (v.state === "changed") {
    const names = v.changed.map((c) => name(c.rank.skillId));
    const one = v.changed.length === 1;
    return {
      headline: "This rank may be old",
      why: `${list(names)} changed after ${one ? "its" : "their"} proof, so ${one ? `its ${pts(v.changed[0].rank.lift)} may` : "their points may"} no longer hold. Prove ${one ? "it" : "them"} again in Claude before you choose.`,
    };
  }
  const top = v.picks.map((p) => name(p.skillId));
  const lead = v.picks.length > 1 ? `${pts(v.picks[0].lift)} each, a tie` : pts(v.picks[0].lift);
  const against = v.next ? `, against ${v.next.lift >= 0 ? "+" : ""}${v.next.lift} for ${name(v.next.skillId)}` : "";
  return {
    headline: v.picks.length > 1 ? `Best pick: ${list(top)}, tied` : `Best pick: ${top[0]}`,
    why: `${lead}${against}. Each skill is scored by its own checks, with it and without it, on the same input, at least ${v.runs} ${v.runs === 1 ? "run" : "runs"} each side.`,
  };
}

/** Reads the current folder of a skill, or null when it cannot be read. */
export function folderNow(dir: string): FolderRecord | null {
  try {
    return folderRecord(dir);
  } catch {
    return null;
  }
}

/** A job's ranking, each ranked skill's change since its proof, and the verdict, read from this repo. */
export function jobVerdictFor(skills: { id: string; dir: string | null }[], root = repoRoot()) {
  const inputs = skills.map((s) => ({ skillId: s.id, verdicts: readRuns(s.id, root) }));
  const ranking = rankJob(inputs, (t) => stagedPrompt(t, root));
  const changes =
    ranking.state === "ranked"
      ? ranking.ranks.map((r) => {
          const dir = skills.find((s) => s.id === r.skillId)?.dir ?? null;
          return rankChange(r.skillId, inputs.find((i) => i.skillId === r.skillId)!.verdicts, ranking.task, dir ? folderNow(dir) : null);
        })
      : [];
  return { ranking, changes, verdict: jobVerdict(ranking, skills.length, changes) };
}

const runsWord = (n: number) => `${n} ${n === 1 ? "run" : "runs"}`;

/** The line under each ranked skill: its own lift, from its own checks, with the sample size. */
export function liftLine(r: Rank): string {
  const w = r.withSkill;
  const o = r.withoutSkill;
  const size = w.runs === o.runs ? `${runsWord(w.runs)} each side` : `${runsWord(w.runs)} with it, ${runsWord(o.runs)} without it`;
  return `${pts(r.lift)} · its checks: ${w.passed} of ${w.of} passed with it, ${o.passed} of ${o.of} without it · ${size}`;
}
