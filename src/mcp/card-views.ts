/**
 * What a chat card shows, built from the same snapshot the tools answer from. Each view also carries its plain text,
 * which is what Claude reads and what shows where a card cannot. Fixed rules only: no model writes any of it.
 */
import type { ObservedLine, ObservedUse, ProofState, RatingLoop } from "../api/schema";
import { findJob, findSkill, skillsWithNoJob, type Snapshot } from "../core/data";
import { APP_NOT_RUNNING } from "../core/app-link";
import { verdictWords, type JobVerdict } from "../core/job-verdict";
import type { LineFlag } from "../core/flags";
import type { ProofPlan } from "../core/proof-plan";
import { nextToRate, preferenceCounts, sideA, sideOf, type Side } from "../core/pair-preference";

export type Tone = "neutral" | "success" | "warning" | "info";
export type ViewName = "jobs" | "job" | "line" | "prove" | "rate";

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
  /** The words of one SKILL.md line, shown as written. */
  quote?: string;
  /** The main state with its sample size, and the other facts in one line. */
  facts?: { badge: { tone: Tone; word: string }; rest: string };
  proof?: string;
  /** The line a flag button would mark, and when it was flagged, if it was. */
  flag?: { skill: string; line: string; at: string | null };
  /** A pair shown blind, Side A and Side B, with the side chosen if it was rated. canRate is false on sample data. */
  pair?: { job: string; pair: string; a: string[]; b: string[]; chosen: Side | null; canRate: boolean };
  /** The words on the button that opens the app. */
  appLabel?: string;
  /** A large figure and the words after it, such as the tokens a proof costs. */
  total?: { big: string; sub: string };
  /** What to run in the Code tab. The card shows it; it runs nothing. */
  handoff?: { where: string; steps: string[]; note: string };
  /** A "Not now" button, and what the card says after it. Nothing is called. */
  decline?: string;
  /** A closing line under the buttons. */
  footer?: string;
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
  const loop = s.ratingLoops.find((l) => l.jobId === job.id);
  const rated = loop ? loop.pairs.filter((p) => p.preference).length : 0;
  const rateRow: CardRow[] = loop?.pairs.length
    ? [{ title: "Pairs from runs with and without a skill", sub: `${rated} of ${plural(loop.pairs.length, "pair")} rated, blind`, open: { view: "rate", id: job.id, label: "Rate pairs" } }]
    : [];
  const meta = `From ${name(job.claims[0]?.skillId ?? "")} · ${plural(job.claims.length, "skill claims", "skills claim")} this job · from ${source(s)}`;
  const text = [
    `${job.title}: ${plural(job.claims.length, "skill claims", "skills claim")} it. ${rows.map((r) => `${r.title}${r.aside ? ` (${r.aside})` : ""}`).join(", ")}.`,
    verdict.text,
    ...(rateRow.length ? [`Your rating: ${rateRow[0].sub}.`] : []),
    ...notChecked.map((n) => `Not checked: ${n}`),
  ].join("\n");
  return {
    view: "job",
    id: job.id,
    title: job.title,
    meta,
    sections: [{ title: null, rows }, ...(rateRow.length ? [{ title: "Your rating", rows: rateRow }] : [])],
    verdict,
    back: { view: "jobs", label: "All jobs" },
    notChecked,
    ...withApp(`/jobs/${encodeURIComponent(job.id)}`, appUrl),
    text,
  };
}

/** A day in plain words. Read in UTC, so the same sessions give the same card on every machine. */
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });

/** The line to show when none is named: the one broken most, then skipped most, then the first. */
export function lineToShow(o: ObservedUse): ObservedLine | null {
  const worst = [...o.lines].sort((a, b) => b.counts.broken - a.counts.broken || b.counts.skipped - a.counts.skipped || a.n - b.n);
  return worst[0] ?? null;
}

/** One line of a skill against the person's own sessions, with a button to flag it and a link to it in the app. */
export function lineView(skill: { id: string; name: string }, o: ObservedUse, l: ObservedLine, appUrl: string | null, flag: LineFlag | null, canFlag = true): CardView {
  const judged = o.judged;
  const c = l.counts;
  const followedWord = l.check === "never-written" ? "not written" : "followed";
  const states = [
    c.broken ? { tone: "warning" as Tone, word: `Broken in ${c.broken} of ${judged}`, plain: `broken in ${c.broken} of ${plural(judged, "session")}`, n: c.broken } : null,
    c.skipped ? { tone: "warning" as Tone, word: `Skipped in ${c.skipped} of ${judged}`, plain: `skipped in ${c.skipped} of ${plural(judged, "session")}`, n: c.skipped } : null,
    c.followed ? { tone: "success" as Tone, word: `${followedWord === "followed" ? "Followed" : "Not written"} in ${c.followed} of ${judged}`, plain: `${followedWord} in ${c.followed} of ${plural(judged, "session")}`, n: c.followed } : null,
    c["did-not-come-up"] ? { tone: "neutral" as Tone, word: `Did not come up in ${c["did-not-come-up"]} of ${judged}`, plain: `did not come up in ${c["did-not-come-up"]} of ${plural(judged, "session")}`, n: c["did-not-come-up"] } : null,
  ].filter((x) => x !== null);
  const [main, ...others] = states;
  const short = (w: string) => w.replace(new RegExp(` of ${judged}$`), "");
  const last = l.sessions.find((x) => x.state === "broken" || x.state === "skipped");
  const lastWord = last ? `last ${last.state} ${day(last.date)}${last.turn !== undefined ? `, turn ${last.turn}` : ""}` : null;
  const rest = [...others.map((x) => short(x.word)), ...(lastWord ? [lastWord] : [])].join(" · ");
  const broke = l.sessions.find((x) => x.state === "broken" && x.proof);
  const ran = l.sessions.find((x) => x.state === "followed" && x.proof);
  const proof = c.broken && broke
    ? `Proof: Claude wrote "${broke.proof}"${broke.file ? ` in ${broke.file}` : ""}.`
    : c.skipped
      ? `Proof: in ${c.skipped === 1 ? "that session" : `those ${c.skipped} sessions`} the log has no such command.`
      : ran
        ? `Proof: Claude ran "${ran.proof}".`
        : undefined;
  const kind = l.kind.charAt(0).toUpperCase() + l.kind.slice(1);
  const plainProof = proof ? ` ${proof}` : "";
  const flagged = flag ? ` You flagged this line on ${day(flag.at)}.` : "";
  const text = `${skill.name} line ${l.n} (${kind}): ${states.map((x, i) => (i === 0 ? x.plain : x.plain.replace(/ of \d+ sessions?$/, ""))).join(", ") || "no session to count yet"}.${plainProof}${flagged} Open it in the app to see each session.`;
  return {
    view: "line",
    id: l.lineId,
    title: `${skill.name} · line ${l.n}`,
    meta: `${kind} · read from ${plural(judged, "session")} in this repo`,
    sections: [],
    quote: l.text,
    ...(main ? { facts: { badge: { tone: main.tone, word: main.word }, rest } } : {}),
    ...(proof ? { proof } : {}),
    ...(canFlag ? { flag: { skill: skill.id, line: l.lineId, at: flag?.at ?? null } } : {}),
    notChecked: o.notJudged.map((x) => `${plural(x.sessions, "session")}, because the ${x.reason === "skill changed since" ? "skill changed afterwards" : "skill was loaded after a compaction"}.`),
    ...withApp(`/skills/${encodeURIComponent(skill.id)}/anatomy/lines/${encodeURIComponent(l.lineId)}`, appUrl),
    appLabel: `Open line ${l.n} in the app`,
    text,
  };
}

/** What proving a job would run and cost. The card asks where to send it; nothing runs from the card. */
export function proveView(plan: ProofPlan, appUrl: string | null): CardView {
  const each = plan.runsPerSide > 1 ? ` · ${plan.runsPerSide} runs` : "";
  const rows: CardRow[] = plan.sides.map((x) => ({ title: x.name, sub: x.skillId ? "With this skill" : "Claude with no skill, for comparison", aside: x.perRun !== null ? `${kTokens(x.perRun)} a run${each}` : "no estimate yet" }));
  const unknown = plan.sides.filter((x) => x.perRun === null).map((x) => x.name);
  const notChecked = [
    ...(unknown.length ? [`Token estimate for ${unknown.join(", ")}: no run here has reported its cost yet, so there is no total. The app shows its estimate before anything runs.`] : []),
    ...(plan.prompt ? [] : ["The same input: none found, so each skill would run on a task from its own description."]),
  ];
  const names = plan.sides.map((x) => (x.skillId ? x.name : "no skill")).join(", ");
  const cost = plan.total !== null ? `, ${kTokens(plan.total)} in all` : "";
  const text = [
    `Prove ${plan.title}: ${plural(plan.runs, "run")} (${names})${cost}. Waiting for you to choose the Code tab or the app. Nothing has run.`,
    ...notChecked.map((n) => `Not checked: ${n}`),
  ].join("\n");
  return {
    view: "prove",
    id: plan.jobId,
    title: `Prove ${plan.title}`,
    meta: plan.prompt ? `Same input for all: ${plan.prompt}` : "No shared input yet",
    sections: [{ title: null, rows }],
    ...(plan.total !== null ? { total: { big: kTokens(plan.total), sub: `for ${plural(plan.runs, "run")}, on your own Claude plan` } } : {}),
    handoff: {
      where: "Run in the Code tab",
      steps: plan.commands,
      note: "Open the Code tab in this repo and run these. Each one prints the command that runs the proof, with and without the skill; nothing runs until you run that command. Then run npx rerunix evals import with each skill to judge the runs.",
    },
    decline: "Nothing ran. Ask again whenever you want to prove it.",
    footer: "Rerunix never starts a run on its own. The run happens where you send it, and its log comes back to Rerunix.",
    notChecked,
    ...withApp(`/jobs/${encodeURIComponent(plan.jobId)}`, appUrl),
    appLabel: "Run compare in the app",
    text,
  };
}

/** One pair of a job shown blind, to rate with one tap; when every pair has its rating, what the ratings say. */
export function rateView(loop: RatingLoop, jobTitle: string, name: (id: string) => string, appUrl: string | null, canRate: boolean): CardView | null {
  if (!loop.pairs.length) return null;
  const total = loop.pairs.length;
  const counts = preferenceCounts(loop);
  const rated = counts.reduce((n, c) => n + c.rated, 0);
  const app = { ...withApp(`/jobs/${encodeURIComponent(loop.jobId)}`, appUrl), appLabel: "Rate line by line in the app" };
  const p = nextToRate(loop);
  if (!p) {
    const rows: CardRow[] = counts.map((c) => ({
      title: name(c.skillId),
      sub: `With the skill better in ${c.skill} of ${c.rated}, without it in ${c.none}, about the same in ${c.same}.`,
    }));
    return {
      view: "rate",
      id: loop.jobId,
      title: "Every pair is rated",
      meta: `${jobTitle} · ${plural(total, "pair")} · rated by you`,
      sections: [{ title: null, rows }],
      notChecked: [],
      footer: "Your ratings are saved on your computer. No model gave a rating.",
      ...app,
      text: [`${jobTitle}: all ${plural(total, "pair")} rated by the person.`, ...rows.map((r) => `${r.title}: ${lowerFirst(r.sub)}`)].join("\n"),
    };
  }
  const items = (side: "skill" | "none") => (side === "skill" ? p.withSkill : p.noSkill).map((x) => x.text);
  const a = sideA(loop.jobId, p.id);
  return {
    view: "rate",
    id: loop.jobId,
    title: `Rate pair ${p.index} of ${total}`,
    meta: `${jobTitle} · ${p.file} · blind`,
    sections: [],
    pair: { job: loop.jobId, pair: p.id, a: items(a), b: items(a === "skill" ? "none" : "skill"), chosen: p.preference ? sideOf(loop.jobId, p.id, p.preference.choice) : null, canRate },
    notChecked: [],
    footer: canRate ? `Each tap is saved on your computer. ${rated} of ${total} rated.` : "Sample data: rate pairs on your own repo.",
    ...app,
    text: `Pair ${p.index} of ${total} for ${jobTitle}, blind. ${rated} of ${total} rated. Rate it on the card or in the app. Rerunix does not read your rating from this chat.`,
  };
}
