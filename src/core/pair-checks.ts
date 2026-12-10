/**
 * Script checks on a recorded pair. A line of the skill that bans a quoted or code-marked text
 * ("No button reads "Submit"") is checked by looking for that text in each item of both outputs.
 * The check is filled from the line's own words: no model, and nothing written for one skill.
 * Same pair, same result.
 */
import { bannedTexts, writtenLineWith, type Banned } from "./observe";
import type { PairLineCheck } from "../api/schema";


/** True when this output item holds the banned text: as the whole item, or as a whole quoted piece or token inside it. */
export function itemBreaks(banned: Banned, text: string): boolean {
  if (banned.as === "copy" && text.trim().toLowerCase() === banned.text.toLowerCase()) return true;
  return writtenLineWith(banned, text) !== null;
}

/** True when a script already checks this rating line, so a person does not rate it too. */
export function checkedByScript(criterionText: string, checks: PairLineCheck[]): boolean {
  // The check was made from this very line, or from a line that bans every text this one bans.
  if (checks.some((c) => c.text === criterionText)) return true;
  const banned = bannedTexts(criterionText).map((b) => b.text);
  return banned.length > 0 && checks.some((c) => (c.kind ?? "never-written") === "never-written" && banned.every((t) => c.banned.includes(t)));
}
