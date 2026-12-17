/**
 * What the MCP server sends back for one tool call: the answer as JSON, and for a tool with a card, the card's view
 * and the same content in plain words after it. Claude reads the text; the host draws the card from the view.
 */
import type { DataMode } from "../api/schema";
import { readAppLink } from "../core/app-link";
import { findJob, findLoop, findSkill, snapshot, type Snapshot } from "../core/data";
import { jobVerdictFor, type JobVerdict } from "../core/job-verdict";
import { repoRoot, resolveSkillPath } from "../core/paths";
import path from "node:path";
import { proofPlan } from "../core/proof-plan";
import { inChat } from "./home";
import { jobsView, jobView, lineToShow, lineView, proveView, rateView, startView, statusView, type CardView, type ViewName } from "./card-views";
import { answerSessionLogs } from "../core/config";
import { preferPair, type Side } from "../core/pair-preference";
import { observedUse } from "../core/real-use";
import { flagLine, flagOf } from "../core/flags";
import { callTool, isToolError, statusFor, type ToolName } from "./tools";

/** One card view, read from this repo: what list_jobs and get_job show, and what the card's own buttons open. */
export function cardView(view: ViewName, id: string | undefined, mode: DataMode, root = repoRoot(), line?: string, query?: string): CardView | null {
  if (view === "status") return statusView(statusFor(mode, root), readAppLink(root), inChat());
  if (view === "start") return startView(statusFor(mode, root), readAppLink(root), inChat());
  const s = snapshot(mode, root);
  // In chat there are no sessions to show a line against: the answer says where real use is seen instead.
  if (view === "line") return id && !inChat() ? lineCard(s, id, line, root) : null;
  if (view === "prove") {
    const plan = id ? proofPlan(s, id, root) : null;
    return plan ? proveView(plan, readAppLink(root), inChat()) : null;
  }
  if (view === "rate") return id ? rateCard(s, id, root) : null;
  const verdictOf = (jobId: string) => (s.mode === "real" ? verdictForJob(s, jobId, root) : null);
  if (view === "jobs") return jobsView(s, readAppLink(root), verdictOf, query);
  return id ? jobView(s, id, readAppLink(root), verdictOf) : null;
}

/** The tools that show a card, and which view each opens. */
const CARDS: Partial<Record<ToolName, (args: Record<string, unknown>, mode: DataMode, root: string) => CardView | null>> = {
  get_started: (_a, mode, root) => cardView("start", undefined, mode, root),
  read_skills: (_a, mode, root) => cardView("start", undefined, mode, root),
  get_status: (_a, mode, root) => cardView("status", undefined, mode, root),
  list_jobs: (a, mode, root) => cardView("jobs", undefined, mode, root, undefined, typeof a.query === "string" ? a.query : undefined),
  get_job: (a, mode, root) => cardView("job", String(a.id ?? ""), mode, root),
  estimate_job: (a, mode, root) => cardView("prove", String(a.id ?? ""), mode, root),
  // After Claude records a pair, the card shows the first pair still to rate. A refused recording is an error, with no card.
  record_pair: (a, mode, root) => cardView("rate", String(a.job ?? ""), mode, root),
  get_real_use: (a, mode, root) => cardView("line", String(a.id ?? ""), mode, root, a.line === undefined ? undefined : String(a.line)),
};

/** One line of a skill against the person's sessions: the line named, by id or number, or else the one that needs a look most. */
function lineCard(s: Snapshot, skillId: string, line: string | undefined, root: string): CardView | null {
  const skill = findSkill(s, skillId);
  const o = skill ? observedUse(s, skill.id, root) : null;
  if (!skill || !o || o.state !== "seen" || !o.judged) return null;
  const l = line === undefined ? lineToShow(o) : o.lines.find((x) => x.lineId === line || String(x.n) === line);
  // Sample data is not the person's repo: its lines show, but there is nothing of theirs to flag.
  return l ? lineView({ id: skill.id, name: skill.name }, o, l, readAppLink(root), s.mode === "real" ? flagOf(skill.id, l.lineId, root) : null, s.mode === "real") : null;
}

/** Flags one line from the card, then shows the line again with the flag on it. Only the card calls it. */
export function flagAnswer(skillId: string, line: string, mode: DataMode, root = repoRoot()) {
  const s = snapshot(mode, root);
  const skill = findSkill(s, skillId);
  const o = skill ? observedUse(s, skill.id, root) : null;
  const l = s.mode === "real" ? o?.lines.find((x) => x.lineId === line) : undefined;
  if (!skill || !o || !l) return { content: [{ type: "text" as const, text: `No line "${line}" of a skill "${skillId}" to flag.` }], isError: true as const };
  flagLine({ skill: skill.id, line: l.lineId, n: l.n, text: l.text }, root);
  return cardAnswer("line", skill.id, mode, root, l.lineId);
}

/** The person's answer to reading past sessions, from the card's Allow or Don't allow button. Only the card calls it. */
export function sessionsAnswer(allowed: boolean, view: "start" | "status", mode: DataMode, root = repoRoot()) {
  if (snapshot(mode, root).sample) return { content: [{ type: "text" as const, text: "Sample data is on. Turn it off in the Rerunix app first." }], isError: true as const };
  answerSessionLogs(allowed, root);
  return cardAnswer(view, undefined, mode, root);
}

/** The pairs of one job to rate, blind. Sample pairs show, but rating is for the person's own repo. */
function rateCard(s: Snapshot, jobId: string, root: string): CardView | null {
  const job = findJob(s, jobId);
  const loop = findLoop(s, jobId);
  if (!job || !loop) return null;
  return rateView(loop, job.title, (id) => findSkill(s, id)?.name ?? id, readAppLink(root), s.mode === "real");
}

/** Saves the card's one rating for a pair, then shows the next pair to rate. Only the card calls it. */
export function rateAnswer(jobId: string, pairId: string, side: Side, mode: DataMode, root = repoRoot()) {
  const s = snapshot(mode, root);
  if (s.mode !== "real") return { content: [{ type: "text" as const, text: "Sample data is on. Rate pairs on your own repo." }], isError: true as const };
  const r = preferPair(jobId, pairId, side, root);
  if (!r.ok) return { content: [{ type: "text" as const, text: r.message }], isError: true as const };
  return cardAnswer("rate", jobId, mode, root);
}

/** A job's ranking verdict, read from this repo's judged runs, as the job page and get_job read it. */
function verdictForJob(s: Snapshot, jobId: string, root: string): JobVerdict | null {
  const job = findJob(s, jobId);
  if (!job) return null;
  const skills = job.claims.map((c) => {
    const sk = findSkill(s, c.skillId);
    return { id: c.skillId, dir: sk ? path.dirname(resolveSkillPath(sk.path, root)) : null };
  });
  return jobVerdictFor(skills, root).verdict;
}

export const hasCard = (name: ToolName) => name in CARDS;

/** What Claude reads in place of the card's words when the host draws the card, so the answer is not said twice. */
export const CARD_SHOWN = "The person sees this answer as a card above your reply. Do not repeat the card's rows as text or a table. Say only what the card does not show, in a sentence or two, or nothing.";

/** A tool's answer. drawsCards: the host said, when it connected, that it draws the Rerunix card. */
export function toolAnswer(name: ToolName, args: Record<string, unknown>, mode: DataMode, root = repoRoot(), drawsCards = false) {
  const answer = callTool(name, args, mode, root);
  const json = { type: "text" as const, text: JSON.stringify(answer, null, 2) };
  if (isToolError(answer)) return { content: [json], isError: true as const };
  const card = CARDS[name]?.(args, mode, root);
  if (!card) return { content: [json] };
  // JSON stays first, as every client has read it. A host that draws the card gets a note in place of the plain words.
  const words = drawsCards ? `${CARD_SHOWN} The card says: ${card.meta}.` : card.text;
  return { content: [json, { type: "text" as const, text: words }], structuredContent: { card } };
}

/** The answer to the card's own call for another view. Only the card calls it; Claude does not see it. */
export function cardAnswer(view: ViewName, id: string | undefined, mode: DataMode, root = repoRoot(), line?: string) {
  const card = cardView(view, id, mode, root, line);
  if (!card) return { content: [{ type: "text" as const, text: `No ${view} with id "${id ?? ""}".` }], isError: true as const };
  return { content: [{ type: "text" as const, text: card.text }], structuredContent: { card } };
}
