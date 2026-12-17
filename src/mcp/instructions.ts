/**
 * What the MCP server tells the agent about itself when it connects, and the Rerunix skill it serves.
 * The words match skills/rerunix/SKILL.md; a test keeps the limits the same in both.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SERVER_INSTRUCTIONS = [
  "Rerunix answers questions about the person's Claude skills (in chat, the skills Claude keeps for their account; in Claude Code, the project's own, plus ~/.claude/skills and plugins): the jobs each skill says it does, which skills claim the same job and which has the most proof, each skill taken apart line by line, which lines Claude followed or skipped in the person's past sessions, and what proving a job would cost.",
  "How it helps you: it shows which skill does a job best, so you pick the right one. It shows which lines of a skill Claude skips, so you know what to watch. It checks a skill before you rely on it.",
  "Call get_started first. It shows the person what Rerunix is and a button for each journey, and tells you each journey's tools in order. If nothing is scanned yet, call read_skills. get_status answers whether Rerunix is ready, at any time.",
  "The journeys: Pick a skill for a job: list_jobs, then get_job. Check a skill: list_skills, get_check, then get_anatomy. See what Claude really did with a skill: get_real_use. Prove which skill does a job better: estimate_job, then get_results. Keep watch after every session: get_hooks. Before you give an answer with counts, pass it to check_draft with the answers it came from.",
  "When a Rerunix card shows an answer, the person already sees it. Do not repeat the card's rows as text or a table; say only what the card does not show.",
  "Run every step yourself and never send the person to a terminal. Two things are theirs alone: allowing Rerunix to read past sessions, with the Allow button on the Rerunix card, which you never do for them in any way; and saying yes before anything that runs a proof or changes their settings, which you ask for and wait on.",
  "Fixed rules do the judging. Never write a rating, a verdict or a winner of your own. Where an answer says \"not enough proof\" or \"not checked\", say that.",
  "Rerunix sends nothing off the machine. It never reads what the person typed. It never spends tokens on its own. It reads past sessions only after the person allows it. A proof runs only after the person says yes to the estimate. In chat you then do the job yourself, with and without each skill on the same input, and save each pair with record_pair; the person rates the pairs on the card, never you.",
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
