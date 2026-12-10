/**
 * Script checks on a recorded pair. A line of the skill that bans a quoted or code-marked text
 * ("No button reads "Submit"") is checked by looking for that text in each item of both outputs.
 * The check is filled from the line's own words: no model, and nothing written for one skill.
 * Same pair, same result.
 */
import { bannedTexts, writtenLineWith, type Banned } from "./observe";
import type { PairLineCheck } from "../api/schema";

type Item = { key: string; text: string };
/** The part of a line test a pair check needs. */
export type PairTest = { lineId: string; n: number; text: string; lineHash: string; targets: { name: string; as: string }[] };

/** True when this output item holds the banned text: as the whole item, or as a whole quoted piece or token inside it. */
export function itemBreaks(banned: Banned, text: string): boolean {
  if (banned.as === "copy" && text.trim().toLowerCase() === banned.text.toLowerCase()) return true;
  return writtenLineWith(banned, text) !== null;
}

function side(banned: Banned[], items: Item[]) {
  return { items: items.length, broken: items.filter((i) => banned.some((b) => itemBreaks(b, i.text))).map((i) => i.key) };
}

/** One check per proven "never written" test, run on both sides of the pair. */
export function pairLineChecks(tests: PairTest[], withSkill: Item[], noSkill: Item[]): PairLineCheck[] {
  return tests.map((t) => {
    const banned: Banned[] = t.targets.map((x) => ({ text: x.name, as: x.as === "code" ? "code" : "copy" }));
    return { lineId: t.lineId, n: t.n, text: t.text, lineHash: t.lineHash, banned: banned.map((b) => b.text), withSkill: side(banned, withSkill), noSkill: side(banned, noSkill) };
  });
}

/** True when a script already checks this rating line, so a person does not rate it too. */
export function checkedByScript(criterionText: string, checks: PairLineCheck[]): boolean {
  const banned = bannedTexts(criterionText).map((b) => b.text);
  return banned.length > 0 && checks.some((c) => banned.every((t) => c.banned.includes(t)));
}
