/**
 * What a chat card shows, built from the same snapshot the tools answer from. Each view also carries its plain text,
 * which is what Claude reads and what shows where a card cannot. Fixed rules only: no model writes any of it.
 */
import type { ProofState } from "../api/schema";
import { findSkill, type Snapshot } from "../core/data";
import { APP_NOT_RUNNING } from "../core/app-link";
import type { JobVerdict } from "../core/job-verdict";

export type Tone = "neutral" | "success" | "warning" | "info";

export interface CardRow {
  title: string;
  sub: string;
  badge?: { tone: Tone; word: string };
}

export interface CardView {
  view: "jobs";
  title: string;
  /** The sample size and where the evidence came from. */
  meta: string;
  rows: CardRow[];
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

/** The jobs in this repo, each with the skills that claim it and its state. On a real repo, a job with proof runs shows its ranking verdict, as the job page does. */
export function jobsView(s: Snapshot, appUrl: string | null, verdictOf: (jobId: string) => JobVerdict | null = () => null): CardView {
  const name = (id: string) => findSkill(s, id)?.name ?? id;
  const badgeOf = (j: Snapshot["jobs"][number]) => {
    const v = verdictOf(j.id);
    return (v && verdictBadge(v, name)) ?? STATE_BADGE[j.state];
  };
  const proven = s.jobs.filter((j) => j.state === "proven").length;
  const rows = s.jobs.map((j) => ({
    title: j.title,
    sub: `${plural(j.claims.length, "skill claims", "skills claim")} it · ${j.claims.map((c) => name(c.skillId)).join(", ")}`,
    badge: badgeOf(j),
  }));
  // On a real repo the count follows the ranking, as the badges do; the sample has no ranking, so it counts proven jobs.
  const best = s.jobs.filter((j) => verdictOf(j.id)?.state === "best").length;
  const count = s.mode === "real" ? `${best} with a best pick` : `${proven} proven`;
  const meta = `${plural(s.jobs.length, "job")} · ${count} · from ${source(s)}`;
  const notChecked = s.mode === "empty" ? ["No jobs yet: nothing has been scanned. Run npx rerunix scan in the repo."] : [];
  const list = s.jobs.map((j) => `${j.title} (${j.claims.map((c) => name(c.skillId)).join(", ")}; ${lowerFirst(badgeOf(j).word)})`);
  const text = [
    `${plural(s.jobs.length, "job")}, ${count}, from ${source(s)}.${list.length ? ` ${list.join(", ")}.` : ""}`,
    ...notChecked.map((n) => `Not checked: ${n}`),
  ].join("\n");
  return { view: "jobs", title: "Jobs in this repo", meta, rows, notChecked, ...withApp("/jobs", appUrl), text };
}
