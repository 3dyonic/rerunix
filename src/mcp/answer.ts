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
import { jobsView, type CardView } from "./card-views";
import { callTool, isToolError, type ToolName } from "./tools";

/** The tools that show a card, and how each builds its view. */
const CARDS: Partial<Record<ToolName, (mode: DataMode, root: string) => CardView>> = {
  list_jobs: (mode, root) => {
    const s = snapshot(mode, root);
    return jobsView(s, readAppLink(root), (id) => (s.mode === "real" ? verdictForJob(s, id, root) : null));
  },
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
  const card = CARDS[name]?.(mode, root);
  if (!card) return { content: [json] };
  // JSON stays first, as every client has read it; the plain words follow.
  return { content: [json, { type: "text" as const, text: card.text }], structuredContent: { card } };
}
