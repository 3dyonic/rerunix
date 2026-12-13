/**
 * The anatomy as the screens show it (5.1 summary, 5.2 line by line). Sample mode has a made-up one;
 * in your repo it is read from the SKILL.md itself, one skill at a time, when its page opens.
 */
import fs from "node:fs";
import type { Anatomy, AnatomyLine, HeldBy, ObservedUse } from "../api/schema";
import { anatomyOfFile, type AnatomyEntry, type AnatomyRecord } from "./anatomy";
import { checkSkill, type ShapeResult } from "./skill-check";
import type { Snapshot } from "./data";
import { KIND_LABEL, makeTests, type LineTest } from "./line-tests";
import { NOT_CHECKED } from "./not-checked";
import { absolute } from "./paths";

const KIND: Record<AnatomyEntry["kind"], { word: string; tells: string }> = {
  when: { word: "When", tells: "When to use the skill, and when not to" },
  input: { word: "Input", tells: "What Claude needs before it starts" },
  step: { word: "Step", tells: "What to do, in order" },
  rule: { word: "Rule", tells: "What must always or never happen" },
  output: { word: "Output", tells: "The shape of what Claude hands back" },
  promise: { word: "Promise", tells: "What the result will be like" },
  unsorted: { word: "Unsorted", tells: "Lines Rerunix can’t tell what they ask: each says why" },
};
const HOLD: Record<HeldBy, string> = { script: "script", tool: "tool", template: "template", words: "words only" };
const HOLDS: HeldBy[] = ["script", "tool", "template", "words"];

function holdsToday(l: AnatomyEntry): string {
  if (l.heldBy === "script") return `The line names ${l.scripts.join(", ")}, a file in the skill folder. The file is there; only a session shows whether it ran.`;
  if (l.heldBy === "tool") return `The line names the tool ${l.tools.join(", ")}. Only a session shows whether Claude called it.`;
  if (l.heldBy === "template") return "A fixed shape the output fills. Nothing checks it here.";
  return "Words only. Claude may follow it or skip it.";
}

/**
 * What can check the line, read from the skill's own test pack: the same answer the tests give. A line with
 * no proven test is one only a person can rate.
 */
function canCheck(l: AnatomyEntry, tests: LineTest[]): string {
  const mine = tests.filter((t) => t.lineId === l.id);
  const proven = mine.filter((t) => t.proof.state === "proven");
  if (proven.some((t) => t.kind === "step-happened")) return "Whether it happened in your sessions, after the skill was loaded.";
  if (proven.some((t) => t.kind === "never-written")) return "Whether Claude wrote the text this line bans, in your sessions and in a recorded pair.";
  if (proven.length) return `A script checks it on a recorded pair, with and without the skill (${proven.map((t) => KIND_LABEL[t.kind]).join(", ")}): ${proven[0].checks}`;
  const dropped = mine.find((t) => t.proof.state === "dropped");
  if (dropped) return `Its test was dropped (${dropped.proof.reason}) It waits on your rating list.`;
  return "No check fits this line. It waits on your rating list.";
}

/** Turns the reader's record into what the anatomy screens show. Counts come straight from the record. */
export function anatomyView(r: AnatomyRecord): Anatomy {
  const words = r.heldBy.words ?? 0;
  const tests = makeTests(r).tests;
  const parts = (Object.keys(KIND) as AnatomyEntry["kind"][])
    .map((k) => {
      const mine = r.lines.filter((l) => l.kind === k);
      const held = HOLDS.map((h) => ({ h, n: mine.filter((l) => l.heldBy === h).length })).filter((x) => x.n);
      return { part: KIND[k].word, lines: mine.length, tells: KIND[k].tells, heldBy: held.length === 1 ? cap(HOLD[held[0].h]) : held.map((x) => `${x.n} ${HOLD[x.h]}`).join(" · ") };
    })
    .filter((p) => p.lines > 0);
  const checkable = r.lines.find((l) => tests.some((t) => t.lineId === l.id && t.proof.state === "proven"));
  return {
    skillId: r.skillId,
    totalLines: r.totalLines,
    instructionLines: r.instructionLines,
    headline: anatomyHeadline(r),
    summary: `Read from the SKILL.md, ${r.totalLines} lines long. ${r.heldBy.script ?? 0} held by a script, ${r.heldBy.tool ?? 0} by a tool, ${r.heldBy.template ?? 0} by a template.`,
    ladder: { script: r.heldBy.script ?? 0, tool: r.heldBy.tool ?? 0, template: r.heldBy.template ?? 0, words },
    parts,
    notInstructions: r.notJudged.length
      ? `Left out of every count, because they tell Claude nothing to do: ${r.notJudged.map((s) => `${s.section} (${s.lines} ${s.lines === 1 ? "line" : "lines"})`).join(", ")}.`
      : "Every section of the file is counted.",
    comparison: "What holds a line is a fact about the file. It is not a score.",
    examples: r.examples.map(({ n, section, kind, text }) => ({ n, section, kind, text })),
    lines: r.lines.map((l) => ({ id: l.id, n: l.n, section: l.section, text: l.text, kind: l.kind, heldBy: l.heldBy, holdsToday: holdsToday(l), canCheck: canCheck(l, tests) })),
    focusLine: (checkable ?? r.lines[0])?.id ?? "",
    lineChecks: [],
  };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The headline counts every line the list shows, sorted and unsorted, so the two never disagree. A skill whose
 * lines sit under headings Rerunix does not know would otherwise read as "1 line" above a list of 35.
 */
export function anatomyHeadline(r: AnatomyRecord): string {
  const words = r.heldBy.words ?? 0;
  const held = `${words} ${words === 1 ? "is" : "are"} held by words only.`;
  const unsorted = r.kinds.unsorted ?? 0;
  if (!unsorted) return `${r.instructionLines} ${r.instructionLines === 1 ? "line asks" : "lines ask"} for something. ${held}`;
  const all = r.lines.length;
  return `${all} ${all === 1 ? "line" : "lines"} read: ${r.instructionLines} ${r.instructionLines === 1 ? "asks" : "ask"} for something, and ${unsorted} ${unsorted === 1 ? "is" : "are"} unsorted: Rerunix can’t tell what ${unsorted === 1 ? "it asks" : "they ask"}. Of the ${r.instructionLines}, ${held}`;
}

const HOLD_WORD: Record<HeldBy, string> = { script: "Names a script", tool: "Tool", template: "Template", words: "Words only" };

/**
 * What a line's hold is called, in the list and in the detail alike. The file only shows that a line names a
 * script; that it ran comes from the person's sessions, so the label says "ran in N of M" only once they were read.
 */
export function lineHold(line: Pick<AnatomyLine, "id" | "heldBy" | "holdsToday">, observed: ObservedUse | null): { label: string; reason: string } {
  const fromFile = { label: HOLD_WORD[line.heldBy], reason: line.holdsToday ?? "" };
  if (line.heldBy !== "script" || observed?.state !== "seen") return fromFile;
  const seen = observed.lines.find((l) => l.lineId === line.id && l.check === "step-happened");
  const of = seen ? seen.counts.followed + seen.counts.skipped + seen.counts.broken : 0;
  if (!seen || !of) return fromFile;
  const ran = seen.counts.followed;
  return {
    label: `Script · ran in ${ran} of ${of} ${of === 1 ? "session" : "sessions"}`,
    reason: `It ran in ${ran} of the ${of} ${of === 1 ? "session" : "sessions"} where the line came up after the skill was loaded.`,
  };
}

/** Why a line was left unsorted, from where it sits. */
export function unsortedWhy(l: { section: string }): string {
  return l.section ? `under “${l.section}”, a heading Rerunix does not know, and it does not read as an instruction` : "before the first heading, and it does not read as an instruction";
}

/**
 * What the source view writes beside each SKILL.md line: its kind and what holds it, or that it is unsorted.
 * Keyed by line number; one file line can hold two instructions. Lines with no entry ask for nothing.
 */
export function sourceMargin(a: Pick<Anatomy, "lines">): Map<number, { lineId: string; text: string }[]> {
  const out = new Map<number, { lineId: string; text: string }[]>();
  for (const l of a.lines) {
    const text = l.kind === "unsorted" ? `Unsorted: ${unsortedWhy(l)}` : `${KIND[l.kind].word} · ${HOLD_WORD[l.heldBy]}`;
    out.set(l.n, [...(out.get(l.n) ?? []), { lineId: l.id, text }]);
  }
  return out;
}

/** One skill's anatomy for the mode the person is in. Null when there is none to show. */
export function anatomyFor(snap: Snapshot, skillId: string): Anatomy | null {
  if (snap.mode !== "real") return snap.anatomies.find((a) => a.skillId === skillId) ?? null;
  const skill = snap.skills.find((s) => s.id === skillId);
  if (!skill || skill.problem) return null;
  const file = absolute(skill.path);
  if (!fs.existsSync(file)) return null;
  try {
    return anatomyView(anatomyOfFile(skill.id, file));
  } catch {
    return null;
  }
}

/** What a skill card shows: how many of its lines something other than words holds, or why that was not read. */
export type HeldCount = { held: number; total: number } | { notChecked: string };

/** Lines held by a script, a tool or a template, out of every line the anatomy shows, sorted and unsorted. */
export function heldCount(a: Pick<Anatomy, "ladder" | "lines">): HeldCount {
  return { held: (a.ladder.script ?? 0) + (a.ladder.tool ?? 0) + (a.ladder.template ?? 0), total: a.lines.length };
}

/** The held count for one skill card, from the same anatomy its page shows. */
export function heldCountFor(snap: Snapshot, skillId: string): HeldCount {
  const skill = snap.skills.find((s) => s.id === skillId);
  if (skill?.problem) return { notChecked: NOT_CHECKED.frontMatter };
  const a = anatomyFor(snap, skillId);
  if (!a) return { notChecked: NOT_CHECKED.fileUnread };
  return heldCount(a);
}

/**
 * One skill's check report in a real repo: its parts, inputs, rules, done check, bundled files and whether its
 * allowed tools fit. It reads no session logs, so a tool name is judged without the person's past sessions.
 * Null when there is no real skill to read.
 */
export function checkFor(snap: Snapshot, skillId: string): ShapeResult | null {
  if (snap.mode !== "real") return null;
  const skill = snap.skills.find((s) => s.id === skillId);
  // A skill whose front matter does not parse is still checked: the check says what it could not read.
  if (!skill) return null;
  const file = absolute(skill.path);
  if (!fs.existsSync(file)) return null;
  try {
    return checkSkill(skill.id, file, { skillNames: new Set(snap.skills.map((s) => s.name)) });
  } catch {
    return null;
  }
}
