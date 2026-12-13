/**
 * Why a card shows no result: a closed list, so every card says the same thing for the same cause. A card shows
 * either a result with its evidence, or one of these lines. Nothing else.
 */
import type { Job } from "../api/schema";

export const NOT_CHECKED = {
  noRun: "Not checked: no test ran yet.",
  waitingRating: "Not checked: the runs wait for your rating.",
  frontMatter: "Not checked: its front matter can’t be read, so its lines were not read.",
  fileUnread: "Not checked: its SKILL.md could not be read.",
  noSessions: "Not checked: no sessions read.",
  neverLoaded: "Not checked: the skill never loaded in the sessions read.",
} as const;

export type NotCheckedWhy = (typeof NOT_CHECKED)[keyof typeof NOT_CHECKED];

/** The line a job card shows when it has no result to show, or null when it has one. */
export function jobNotChecked(job: Pick<Job, "result" | "pendingRatings">): NotCheckedWhy | null {
  if (job.result) return null;
  return job.pendingRatings > 0 ? NOT_CHECKED.waitingRating : NOT_CHECKED.noRun;
}
