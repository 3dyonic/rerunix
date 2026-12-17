/**
 * What a chat card shows, built from the same snapshot the tools answer from. Each view also carries its plain text,
 * which is what Claude reads and what shows where a card cannot. Fixed rules only: no model writes any of it.
 */
import type { ObservedLine, ObservedUse, ProofState, RatingLoop } from "../api/schema";
import { findJob, findSkill, skillsWithNoJob, type Snapshot } from "../core/data";
import { SESSIONS_REFUSED, type AgentStatus } from "../core/agent-status";
import { JOURNEYS, NEVER, REAL_USE_WHERE, WHAT } from "./journeys";
import { verdictWords, type JobVerdict } from "../core/job-verdict";
import type { LineFlag } from "../core/flags";
import type { ProofPlan } from "../core/proof-plan";
import { JOBS_IN_CARD, NO_JOB_IN_CARD, SKILLS_PER_JOB, matchJobs, topJobs } from "./limits";
import { nextToRate, preferenceCounts, preferenceSentence, sideA, sideOf, type Side } from "../core/pair-preference";

export type Tone = "neutral" | "success" | "warning" | "info";
export type ViewName = "start" | "status" | "jobs" | "job" | "line" | "prove" | "rate";

export interface CardRow {
  title: string;
  sub: string;
  badge?: { tone: Tone; word: string };
  /** A short fact at the right, such as a token estimate. */
  aside?: string;
  /** A button that opens another view in the same card. */
  open?: { view: ViewName; id?: string; label: string };
  /** A message the card's Ask button sends to the chat, as the person's own words. */
  ask?: string;
  /** Allow and Don't allow buttons for reading past sessions. Only the person presses them. */
  allow?: boolean;
  /** A Read my skills button. */
  scan?: boolean;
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
  /** The person's yes to a run: the button sends ask to Claude as their message, and Claude runs the steps. The card runs nothing. */
  handoff?: { where: string; steps: string[]; note: string; ask?: string };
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
  if (s.sample) return "sample data, not your own skills";
  if (s.mode === "empty") return "your skills are not read yet";
  return "your skills, as last read";
}

function withApp(path: string, appUrl: string | null) {
  // With no app running, the card's button starts it: the person never needs a terminal.
  return { appPath: path, appUrl: appUrl ? appUrl + path : null, appNote: null };
}

export const SESSIONS_ASK = "Allow Rerunix to read what Claude did with your skills in past sessions. It never reads what you typed, and nothing leaves this machine.";

/** The first card: what Rerunix is, the setup still missing, and a button for each journey. */
export function startView(st: AgentStatus, appUrl: string | null, chat = false): CardView {
  const status = statusView(st, appUrl, chat);
  // Your skills always shows, so the person sees Rerunix found them; past sessions only while there is something to answer.
  const setup = status.sections[0].rows.filter((r, i) => i === 0 || r.allow);
  // In chat, a journey that needs a record of past work says where it works instead of asking for a step that does nothing here.
  const journeys: CardRow[] = JOURNEYS.map((j) => ({ title: j.title, sub: chat && j.id === "real-use" ? j.finishes : j.person ? `Your step: ${lowerFirst(j.person)}` : j.finishes, ask: j.ask }));
  const text = [
    `${WHAT} ${NEVER.join(" ")}`,
    ...setup.map((r) => `${r.title}: ${lowerFirst(r.badge!.word)}. ${r.sub}`),
    "What you can ask:",
    ...JOURNEYS.map((j) => `- ${j.title}: "${j.ask}"`),
  ].join("\n");
  return {
    view: "start",
    title: "Rerunix",
    meta: WHAT,
    sections: [{ title: "Your skills", rows: setup }, { title: "What you can ask", rows: journeys }],
    footer: NEVER.join(" "),
    notChecked: [],
    ...withApp("/", appUrl),
    text,
  };
}

/** Whether Rerunix can answer in this repo yet: the scan, what it found, and past sessions. Words for the person, not for Claude. */
export function statusView(st: AgentStatus, appUrl: string | null, chat = false): CardView {
  const refused = st.next.includes(SESSIONS_REFUSED);
  const found = `${plural(st.skills, "skill")} · ${plural(st.jobs, "job")}`;
  const scanRow: CardRow = st.sample
    ? { title: "Your skills", sub: "Sample data is on: every answer is about made-up skills.", badge: { tone: "info", word: "Sample data" } }
    : st.scanned
      ? { title: "Your skills", sub: st.scannedAt ? `Read on ${day(st.scannedAt)} · ${found}` : found, badge: { tone: "success", word: "Read" }, ...(st.jobs ? { open: { view: "jobs", label: "Jobs" } } : {}) }
      : { title: "Your skills", sub: "Not read yet. Rerunix reads them on your computer and changes nothing.", scan: true, badge: { tone: "warning", word: "Not read yet" } };
  // In chat there is no project, so no record of past work to read: say where it is seen, with nothing to allow.
  const sessionRow: CardRow = chat
    ? { title: "What Claude really did", sub: REAL_USE_WHERE, badge: { tone: "info", word: "Claude Code" } }
    : st.sessionsAllowed
    ? { title: "Past sessions", sub: "Rerunix may read them, to show which lines of a skill Claude followed.", badge: { tone: "success", word: "Allowed" } }
    : refused
      ? { title: "Past sessions", sub: "You said no, so what Claude did with a skill is not shown.", allow: true, badge: { tone: "neutral", word: "Off" } }
      : { title: "Past sessions", sub: SESSIONS_ASK, allow: true, badge: { tone: "warning", word: "Not allowed yet" } };
  const ready = st.scanned && !st.sample;
  const verdict = st.sample
    ? { tone: "info" as Tone, text: "Turn sample data off in the app to see your own skills." }
    : ready
      ? { tone: "success" as Tone, text: "Ready. Ask which skill does a job, or how a skill holds up." }
      : { tone: "warning" as Tone, text: "Not ready yet. Press Read my skills, or ask Claude to." };
  const meta = st.sample ? "From sample data, not your own skills" : st.scanned ? `${found} · from your skills, as last read` : "Your skills are not read yet";
  const text = [
    `Your skills: ${lowerFirst(scanRow.badge!.word)}. ${scanRow.sub}`,
    `Past sessions: ${lowerFirst(sessionRow.badge!.word)}. ${sessionRow.sub}`,
    verdict.text,
  ].join("\n");
  return {
    view: "status",
    title: "Rerunix",
    meta,
    sections: [{ title: null, rows: [scanRow, sessionRow] }],
    verdict,
    notChecked: [],
    ...withApp("/", appUrl),
    text,
  };
}

/** A job's badge from its ranking verdict, when it has proof runs; null leaves the scan's state. */
export function verdictBadge(v: JobVerdict, name: (id: string) => string): { tone: Tone; word: string } | null {
  if (v.state === "best") return { tone: "success", word: v.picks.length > 1 ? "Best pick: a tie" : `Best pick: ${name(v.picks[0].skillId)}` };
  if (v.state === "changed") return { tone: "warning", word: "Changed since proof" };
  return v.proven > 0 ? { tone: "info", word: "Not enough proof" } : null;
}

type VerdictOf = (jobId: string) => JobVerdict | null;

/**
 * The jobs in this repo first, each with the skills that claim it and its state, then the skills that name no job.
 * A long list is cut short, the most-claimed jobs first, and the card says how many it left out. query keeps the jobs
 * whose id or title has those words.
 */
export function jobsView(s: Snapshot, appUrl: string | null, verdictOf: VerdictOf = () => null, query?: string): CardView {
  const name = (id: string) => findSkill(s, id)?.name ?? id;
  const badgeOf = (j: Snapshot["jobs"][number]) => {
    const v = verdictOf(j.id);
    return (v && verdictBadge(v, name)) ?? STATE_BADGE[j.state];
  };
  const matched = matchJobs(s.jobs, query);
  const shown = topJobs(matched, JOBS_IN_CARD);
  const names = (j: Snapshot["jobs"][number]) => {
    const first = j.claims.slice(0, SKILLS_PER_JOB).map((c) => name(c.skillId));
    const rest = j.claims.length - first.length;
    return rest > 0 ? `${first.join(", ")} and ${rest} more` : first.join(", ");
  };
  const proven = s.jobs.filter((j) => j.state === "proven").length;
  const rows: CardRow[] = shown.map((j) => ({
    title: j.title,
    sub: `${plural(j.claims.length, "skill claims", "skills claim")} it · ${names(j)}`,
    badge: badgeOf(j),
    open: { view: "job", id: j.id, label: "Skills" },
  }));
  const noJob = skillsWithNoJob(s);
  const noJobShown = noJob.slice(0, NO_JOB_IN_CARD);
  // On a real repo the count follows the ranking, as the badges do; the sample has no ranking, so it counts proven jobs.
  const best = s.jobs.filter((j) => verdictOf(j.id)?.state === "best").length;
  const count = s.mode === "real" ? `${best} with a best pick` : `${proven} proven`;
  const meta = `${plural(s.jobs.length, "job")} · ${count} · from ${source(s)}`;
  const notChecked = s.mode === "empty" ? ["No jobs yet: your skills are not read yet. Ask Claude to read them."] : [];
  const left = matched.length - shown.length;
  const found = query ? `${plural(matched.length, "job")} match "${query}". ` : "";
  const footer = left > 0 ? `${found}Showing ${shown.length}, the most-claimed first. ${left} more in the app's Jobs page.` : query ? found.trim() : undefined;
  const list = shown.map((j) => `${j.title} (${names(j)}; ${lowerFirst(badgeOf(j).word)})`);
  const noJobMore = noJob.length - noJobShown.length;
  const text = [
    `${plural(s.jobs.length, "job")}, ${count}, from ${source(s)}.${list.length ? ` ${list.join(", ")}.` : ""}`,
    ...(footer ? [footer] : []),
    ...(noJob.length
      ? [`No job found yet: ${noJobShown.map((k) => `${k.name} (${lowerFirst(k.why)})`).join(", ")}${noJobMore > 0 ? `, and ${noJobMore} more` : ""}.`]
      : []),
    ...notChecked.map((n) => `Not checked: ${n}`),
  ].join("\n");
  const noJobRows: CardRow[] = [
    ...noJobShown.map((k) => ({ title: k.name, sub: k.why })),
    ...(noJobMore > 0 ? [{ title: `${noJobMore} more`, sub: "Listed on the app's Skills page." }] : []),
  ];
  return {
    view: "jobs",
    title: "Jobs your skills do",
    meta,
    sections: [{ title: null, rows }, ...(noJob.length ? [{ title: "No job found yet", rows: noJobRows }] : [])],
    ...(footer ? { footer } : {}),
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
    meta: `${kind} · read from ${plural(judged, "session")}`,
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
/**
 * What the Yes button sends to Claude. In chat Claude does the job itself, twice per skill on the same input, and saves
 * each pair for the person to rate on the card. In Claude Code it runs the eval commands, which judge the runs too.
 */
export function proveAsk(plan: ProofPlan, chat: boolean): { ask: string; note: string } {
  const input = plan.prompt ? `the same input for every run: ${plan.prompt}` : "one small task each skill says it does, the same for both runs of a skill";
  if (chat) {
    const skills = plan.sides.filter((x) => x.skillId).map((x) => `${x.name} (${x.skillId})`).join(", ");
    return {
      note: "Sent to Claude. Claude does the job here in chat, with and without each skill, then shows each pair on a card for you to rate.",
      ask: [
        `Yes, prove ${plan.title} now, here in chat. For each skill (${skills}), use ${input}.`,
        "1. Do the job following the skill: read its SKILL.md first and keep to it.",
        "2. Do the same job again without the skill. If you can start a fresh subagent, give it only the task and tell it not to open any SKILL.md. If you cannot, do it without reading the skill, and say so in noSkillRun.",
        `3. Save the pair with record_pair (job ${plan.jobId}): both outputs as short items with matching keys, file as the input you used, and how each side ran.`,
        "Then show me the pairs to rate. Do not rate them yourself and do not say which side is better.",
      ].join("\n"),
    };
  }
  return {
    note: "Sent to Claude. Claude runs the proof in Claude Code, on your own Claude plan, then judges the runs.",
    ask: `Yes, run the proof of ${plan.title} now, in Claude Code in this repo. Run each of these, then the command each one prints, then npx rerunix evals import for each skill to judge the runs:\n${plan.commands.join("\n")}`,
  };
}

export function proveView(plan: ProofPlan, appUrl: string | null, chat = false): CardView {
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
    `Prove ${plan.title}: ${plural(plan.runs, "run")} (${names})${cost}. Waiting for your yes. Nothing has run.`,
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
      where: "Yes, run it",
      steps: chat ? [] : plan.commands,
      ...proveAsk(plan, chat),
    },
    decline: "Nothing ran. Ask again whenever you want to prove it.",
    footer: "Rerunix never starts a run on its own. Nothing runs until you say yes.",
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
      sub: preferenceSentence(c),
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
    footer: canRate ? `Each tap is saved on your computer. ${rated} of ${total} rated.` : "Sample data: rate pairs of your own skills.",
    ...app,
    text: `Pair ${p.index} of ${total} for ${jobTitle}, blind. ${rated} of ${total} rated. Rate it on the card or in the app. Rerunix does not read your rating from this chat.`,
  };
}
