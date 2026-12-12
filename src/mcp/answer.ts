/**
 * What the MCP server sends back for one tool call: the answer as JSON, and for a tool with a card, the card's view
 * and the same content in plain words after it. Claude reads the text; the host draws the card from the view.
 */
import type { DataMode } from "../api/schema";
import { readAppLink } from "../core/app-link";
import { findJob, findSkill, snapshot, type Snapshot } from "../core/data";
import { jobVerdictFor, type JobVerdict } from "../core/job-verdict";
import { repoRoot, resolveSkillPath } from "../core/paths";
import path from "node:path";
import { jobsView, jobView, type CardView, type ViewName } from "./card-views";
import { callTool, isToolError, type ToolName } from "./tools";

/** One card view, read from this repo: what list_jobs and get_job show, and what the card's own buttons open. */
export function cardView(view: ViewName, id: string | undefined, mode: DataMode, root = repoRoot()): CardView | null {
  const s = snapshot(mode, root);
  const verdictOf = (jobId: string) => (s.mode === "real" ? verdictForJob(s, jobId, root) : null);
  if (view === "jobs") return jobsView(s, readAppLink(root), verdictOf);
  return id ? jobView(s, id, readAppLink(root), verdictOf) : null;
}

/** The tools that show a card, and which view each opens. */
const CARDS: Partial<Record<ToolName, (args: Record<string, unknown>, mode: DataMode, root: string) => CardView | null>> = {
  list_jobs: (_a, mode, root) => cardView("jobs", undefined, mode, root),
  get_job: (a, mode, root) => cardView("job", String(a.id ?? ""), mode, root),
};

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

export function toolAnswer(name: ToolName, args: Record<string, unknown>, mode: DataMode, root = repoRoot()) {
  const answer = callTool(name, args, mode, root);
  const json = { type: "text" as const, text: JSON.stringify(answer, null, 2) };
  if (isToolError(answer)) return { content: [json], isError: true as const };
  const card = CARDS[name]?.(args, mode, root);
  if (!card) return { content: [json] };
  // JSON stays first, as every client has read it; the plain words follow.
  return { content: [json, { type: "text" as const, text: card.text }], structuredContent: { card } };
}

/** The answer to the card's own call for another view. Only the card calls it; Claude does not see it. */
export function cardAnswer(view: ViewName, id: string | undefined, mode: DataMode, root = repoRoot()) {
  const card = cardView(view, id, mode, root);
  if (!card) return { content: [{ type: "text" as const, text: `No ${view} with id "${id ?? ""}".` }], isError: true as const };
  return { content: [{ type: "text" as const, text: card.text }], structuredContent: { card } };
}
