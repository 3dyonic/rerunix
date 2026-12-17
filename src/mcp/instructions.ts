/**
 * What the MCP server tells the agent about itself when it connects, and the Rerunix skill it serves.
 * The words match skills/rerunix/SKILL.md; a test keeps the limits the same in both.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SERVER_INSTRUCTIONS = [
  "Rerunix answers questions about the Claude Code skills in this repo: the jobs each skill says it does, which skills claim the same job and which has the most proof, each skill taken apart line by line, which lines Claude followed or skipped in the person's past sessions, and what proving a job would cost.",
  "How it helps you: it shows which skill does a job best, so you pick the right one. It shows which lines of a skill Claude skips, so you know what to watch. It checks a skill before you rely on it.",
  "Call get_status first. Then start from the job: list_jobs, then get_job. For one skill: get_skill, get_anatomy, get_check and get_real_use. For what a proof would cost: estimate_job. Before you give an answer with counts, pass it to check_draft with the answers it came from.",
  "When a Rerunix card shows an answer, the person already sees it. Do not repeat the card's rows as text or a table; say only what the card does not show.",
  "Fixed rules do the judging. Never write a rating, a verdict or a winner of your own. Where an answer says \"not enough proof\" or \"not checked\", say that.",
  "Rerunix sends nothing off the machine. It never reads what the person typed. It never spends tokens on its own. It reads past sessions only after the person allows it. A proof runs only where the person sends it: in the Code tab with the commands estimate_job gives, or in the Rerunix app after they confirm the estimate there.",
  "The Rerunix skill says more, at the resource rerunix://skill.",
].join("\n\n");

export const SKILL_URI = "rerunix://skill";

/** The Rerunix skill's SKILL.md, from the package folder, in the source tree or in the built package. */
export function skillText(): string | null {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 4; i++) {
    const f = path.join(dir, "skills", "rerunix", "SKILL.md");
    if (fs.existsSync(f)) return fs.readFileSync(f, "utf8");
    dir = path.dirname(dir);
  }
  return null;
}
