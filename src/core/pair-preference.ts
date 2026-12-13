/**
 * One rating for a whole pair, given on the chat card. The two sides are shown blind as Side A and Side B, in an
 * order fixed by the pair's ids, so the same pair always shows the same way and no one is told which side had the
 * skill. The rating is one record on the pair in .rerunix/loops/<job>.json: the side chosen and the time.
 */
import crypto from "node:crypto";
import type { RatingLoop, RatingPair } from "../api/schema";
import { readLoops, writeLoop } from "./loops";
import { repoRoot } from "./paths";

export type Side = "A" | "B" | "same";
export type Choice = NonNullable<RatingPair["preference"]>["choice"];

/** Which output shows as Side A. Fixed by the job and pair ids, never by chance. */
export function sideA(jobId: string, pairId: string): "skill" | "none" {
  return crypto.createHash("sha256").update(`${jobId}\n${pairId}`).digest()[0] % 2 === 0 ? "skill" : "none";
}

/** The choice a tap on the card stands for. */
export function choiceOf(jobId: string, pairId: string, side: Side): Choice {
  if (side === "same") return "same";
  const a = sideA(jobId, pairId);
  return side === "A" ? a : a === "skill" ? "none" : "skill";
}

/** The side of the card a saved choice was given on. */
export function sideOf(jobId: string, pairId: string, choice: Choice): Side {
  if (choice === "same") return "same";
  return choice === sideA(jobId, pairId) ? "A" : "B";
}

/** The pair to show next: the first one not rated yet, or null when every pair has its rating. */
export function nextToRate(loop: RatingLoop): RatingPair | null {
  return loop.pairs.find((p) => !p.preference) ?? null;
}

/** Per skill: how many of its pairs were rated, and how each rating went. */
export function preferenceCounts(loop: RatingLoop): { skillId: string; pairs: number; rated: number; skill: number; none: number; same: number }[] {
  const by = new Map<string, { skillId: string; pairs: number; rated: number; skill: number; none: number; same: number }>();
  for (const p of loop.pairs) {
    const c = by.get(p.skillId) ?? { skillId: p.skillId, pairs: 0, rated: 0, skill: 0, none: 0, same: 0 };
    c.pairs++;
    if (p.preference) {
      c.rated++;
      c[p.preference.choice]++;
    }
    by.set(p.skillId, c);
  }
  return [...by.values()];
}

/** How one skill's pairs were rated, in one sentence. The chat card and the job page both say it this way. */
export function preferenceSentence(c: { skill: number; none: number; same: number; rated: number }): string {
  return `With the skill better in ${c.skill} of ${c.rated}, without it in ${c.none}, about the same in ${c.same}.`;
}

/** The ratings given on the chat card for one job: how many pairs are rated, and per skill what the ratings say. */
export function chatRatings(loop: RatingLoop): { rated: number; total: number; rows: { skillId: string; sentence: string }[] } {
  const counts = preferenceCounts(loop);
  return {
    rated: counts.reduce((n, c) => n + c.rated, 0),
    total: loop.pairs.length,
    rows: counts.filter((c) => c.rated > 0).map((c) => ({ skillId: c.skillId, sentence: preferenceSentence(c) })),
  };
}

export type PreferResult = { ok: true; loop: RatingLoop } | { ok: false; message: string };

/** Saves one rating for a pair. A pair already rated keeps its first rating. */
export function preferPair(jobId: string, pairId: string, side: Side, root = repoRoot(), now = new Date()): PreferResult {
  const loop = readLoops(root).find((l) => l.jobId === jobId);
  const pair = loop?.pairs.find((p) => p.id === pairId);
  if (!loop || !pair) return { ok: false, message: `No pair "${pairId}" in the job "${jobId}" to rate.` };
  if (pair.preference) return { ok: true, loop };
  pair.preference = { choice: choiceOf(jobId, pairId, side), at: now.toISOString() };
  writeLoop(root, loop);
  return { ok: true, loop };
}
