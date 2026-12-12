/**
 * What a chat card shows, built from the same snapshot the tools answer from. Each view also carries its plain text,
 * which is what Claude reads and what shows where a card cannot. Fixed rules only: no model writes any of it.
 */
import type { ProofState } from "../api/schema";
import { findJob, findSkill, skillsWithNoJob, type Snapshot } from "../core/data";
import { APP_NOT_RUNNING } from "../core/app-link";
import { verdictWords, type JobVerdict } from "../core/job-verdict";

export type Tone = "neutral" | "success" | "warning" | "info";
export type ViewName = "jobs" | "job";

export interface CardRow {
  title: string;
  sub: string;
  badge?: { tone: Tone; word: string };
  /** A short fact at the right, such as a token estimate. */
  aside?: string;
  /** A button that opens another view in the same card. */
  open?: { view: ViewName; id?: string; label: string };
}

export interface CardView {
  view: ViewName;
  id?: string;
  title: string;
  /** The sample size and where the evidence came from. */
  meta: string;
  sections: { title: string | null; rows: CardRow[] }[];
  /** One line that says what can be chosen, and why. */
  verdict?: { tone: Tone; text: string };
  back?: { view: ViewName; label: string };
  /** What was not checked, each with the reason. */
  notChecked: string[];
  /** The matching page in the app, and its full address when the app is running. */
  appPath: string;
  appUrl: string | null;
  appNote: string | null;
  /** The same content in plain words. */
  text: string;
}

export const STATE_BADGE: Record<ProofState, { tone: Tone; word: string }> = {
  "not-run": { tone: "warning", word: "Not run yet" },
  proven: { tone: "success", word: "Proven" },
  changed: { tone: "warning", word: "Changed since proof" },
  "needs-rating": { tone: "info", word: "Needs your rating" },
  "cant-read": { tone: "warning", word: "Can't read" },
};

const lowerFirst = (w: string) => w.charAt(0).toLowerCase() + w.slice(1);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const kTokens = (n: number) => `about ${n >= 1000 ? `${Math.round(n / 1000)}k` : n} tokens`;

function source(s: Snapshot): string {
  if (s.sample) return "sample data, not your repo";
  if (s.mode === "empty") return "nothing scanned yet";
  return "the last scan of this repo";
}

function withApp(path: string, appUrl: string | null) {
  return { appPath: path, appUrl: appUrl ? appUrl + path : null, appNote: appUrl ? null : APP_NOT_RUNNING };
}

/** A job's badge from its ranking verdict, when it has proof runs; null leaves the scan's state. */
export function verdictBadge(v: JobVerdict, name: (id: string) => string): { tone: Tone; word: string } | null {
  if (v.state === "best") return { tone: "success", word: v.picks.length > 1 ? "Best pick: a tie" : `Best pick: ${name(v.picks[0].skillId)}` };
  if (v.state === "changed") return { tone: "warning", word: "Changed since proof" };
  return v.proven > 0 ? { tone: "info", word: "Not enough proof" } : null;
}

type VerdictOf = (jobId: string) => JobVerdict | null;

/** The jobs in this repo first, each with the skills that claim it and its state, then the skills that name no job. */
export function jobsView(s: Snapshot, appUrl: string | null, verdictOf: VerdictOf = () => null): CardView {
  const name = (id: string) => findSkill(s, id)?.name ?? id;
  const badgeOf = (j: Snapshot["jobs"][number]) => {
    const v = verdictOf(j.id);
    return (v && verdictBadge(v, name)) ?? STATE_BADGE[j.state];
  };
  const proven = s.jobs.filter((j) => j.state === "proven").length;
  const rows: CardRow[] = s.jobs.map((j) => ({
    title: j.title,
    sub: `${plural(j.claims.length, "skill claims", "skills claim")} it · ${j.claims.map((c) => name(c.skillId)).join(", ")}`,
    badge: badgeOf(j),
    open: { view: "job", id: j.id, label: "Skills" },
  }));
  const noJob = skillsWithNoJob(s);
  // On a real repo the count follows the ranking, as the badges do; the sample has no ranking, so it counts proven jobs.
  const best = s.jobs.filter((j) => verdictOf(j.id)?.state === "best").length;
  const count = s.mode === "real" ? `${best} with a best pick` : `${proven} proven`;
  const meta = `${plural(s.jobs.length, "job")} · ${count} · from ${source(s)}`;
  const notChecked = s.mode === "empty" ? ["No jobs yet: nothing has been scanned. Run npx rerunix scan in the repo."] : [];
  const list = s.jobs.map((j) => `${j.title} (${j.claims.map((c) => name(c.skillId)).join(", ")}; ${lowerFirst(badgeOf(j).word)})`);
  const text = [
    `${plural(s.jobs.length, "job")}, ${count}, from ${source(s)}.${list.length ? ` ${list.join(", ")}.` : ""}`,
    ...(noJob.length ? [`No job found yet: ${noJob.map((k) => `${k.name} (${lowerFirst(k.why)})`).join(", ")}.`] : []),
    ...notChecked.map((n) => `Not checked: ${n}`),
  ].join("\n");
  return {
    view: "jobs",
    title: "Jobs in this repo",
    meta,
    sections: [{ title: null, rows }, ...(noJob.length ? [{ title: "No job found yet", rows: noJob.map((k) => ({ title: k.name, sub: k.why })) }] : [])],
    notChecked,
    ...withApp("/jobs", appUrl),
    text,
  };
}

/** The skills that claim one job, the run without a skill to compare with, and whether there is enough proof to choose. */
export function jobView(s: Snapshot, jobId: string, appUrl: string | null, verdictOf: VerdictOf = () => null): CardView | null {
  const job = findJob(s, jobId);
  if (!job) return null;
  const name = (id: string) => findSkill(s, id)?.name ?? id;
  const perRun = (skillId: string | null) => job.estimate?.perSide.find((p) => p.skillId === skillId)?.perRun;
  const v = verdictOf(job.id);
  const rankOf = (id: string) => (v?.state === "best" ? v.picks.find((p) => p.skillId === id) : undefined);
  const rows: CardRow[] = job.claims.map((c) => {
    const sk = findSkill(s, c.skillId);
    const tokens = perRun(c.skillId);
    const pick = rankOf(c.skillId);
    return {
      title: name(c.skillId),
      sub: `Says: ${c.quote}${c.line ? ` (SKILL.md line ${c.line})` : ""}`,
      ...(tokens !== undefined ? { aside: kTokens(tokens) } : {}),
      badge: pick ? { tone: "success", word: "Best pick" } : STATE_BADGE[sk?.state ?? "not-run"],
    };
  });
  const base = perRun(null);
  rows.push({ title: "No skill", sub: "Claude with no skill, for comparison", ...(base !== undefined ? { aside: kTokens(base) } : {}) });
  const words = v ? verdictWords(v, name) : null;
  const verdict = words
    ? { tone: (v!.state === "best" ? "success" : v!.state === "changed" ? "warning" : "info") as Tone, text: `${words.headline}. ${words.why}` }
    : job.result
      ? { tone: "neutral" as Tone, text: job.result.title }
      : { tone: "info" as Tone, text: "Not enough proof to choose yet. Nothing ran yet." };
  const notChecked = job.estimate ? [] : ["Token estimate: none yet, because this job has no sample input to run on."];
  const meta = `From ${name(job.claims[0]?.skillId ?? "")} · ${plural(job.claims.length, "skill claims", "skills claim")} this job · from ${source(s)}`;
  const text = [
    `${job.title}: ${plural(job.claims.length, "skill claims", "skills claim")} it. ${rows.map((r) => `${r.title}${r.aside ? ` (${r.aside})` : ""}`).join(", ")}.`,
    verdict.text,
    ...notChecked.map((n) => `Not checked: ${n}`),
  ].join("\n");
  return {
    view: "job",
    id: job.id,
    title: job.title,
    meta,
    sections: [{ title: null, rows }],
    verdict,
    back: { view: "jobs", label: "All jobs" },
    notChecked,
    ...withApp(`/jobs/${encodeURIComponent(job.id)}`, appUrl),
    text,
  };
}
