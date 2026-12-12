/**
 * Tests made from a skill's own words. Each instruction line is matched against a fixed list of
 * check kinds. A line that fits a kind gets a test filled from its own words; a line that fits none
 * is left with no test. No model writes a test, and nothing is written for one skill.
 *
 * A test is kept only after it is proven on made-up samples: it passes a good one, fails a damaged
 * one, leaves a near miss alone, and gives the same answers twice. A test that fails the proof is
 * dropped and listed with the reason.
 *
 * The tests of one SKILL.md are frozen as a pack with a hash. A changed SKILL.md gets a new pack.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { Hold, LineKind, type AnatomyEntry, type AnatomyRecord } from "./anatomy";
import { bannedTexts, sameClause, targetHit, targetsOf, type Banned, type Probe, type Target } from "./observe";
import { itemBreaks } from "./pair-checks";
import { ensureRerunixDir, repoRoot, rerunixDir } from "./paths";
import type { PairLineCheck } from "../api/schema";
import { DESCRIPTION_RULES, DescriptionTest, descriptionTests } from "./description-tests";
import { asksCommandFirst, clearlyNotCommand, SENTENCE_READER } from "./sentences";
import { columnIndex, listedValues, readTables, TABLE_READER, tableWith, unfence, type ReadTable } from "./tables";

/** Goes up when a kind is added or the meaning of one changes. Part of every pack hash. */
export const KINDS_VERSION = 9;

/** The fixed list. A test of any other kind makes the whole pack fail to load. */
export const TestKind = z.enum(["never-written", "step-happened", "always-written", "text-pattern", "length-limit", "table-shape", "column-filled", "cell-value", "sentence-form"]);
export type TestKind = z.infer<typeof TestKind>;

export const TestTarget = z.object({
  /** The text, command, script or tool, exactly as the line names it. */
  name: z.string().min(1),
  /** How the line names it: quoted copy, code, a script file, a command or a tool. */
  as: z.enum(["copy", "code", "script", "command", "tool", "example", "limit", "table", "column", "form"]),
  /** "table" and "column": the columns that name the table in the skill's own output template. */
  columns: z.array(z.string()).optional(),
  /** "column" in a cell-value test: the values the template lists for the cell. */
  values: z.array(z.string()).optional(),
  /** "example": the shape of the text, as a pattern. Letters, digits and separators in the same order. */
  shape: z.string().optional(),
  /** "limit": the most an item may hold, and of what. */
  max: z.number().int().positive().optional(),
  unit: z.enum(["characters", "words"]).optional(),
});
export type TestTarget = z.infer<typeof TestTarget>;

export const LineTest = z.object({
  lineId: z.string(),
  n: z.number().int().positive(),
  /** The first line of the instruction, as written. */
  text: z.string(),
  /** The hash of the instruction's text. A test whose line is no longer in the file is not run. */
  lineHash: z.string(),
  lineKind: LineKind,
  heldBy: Hold,
  kind: TestKind,
  targets: z.array(TestTarget).min(1),
  /** What the test looks at, in plain words. */
  checks: z.string(),
  /** "proxy": the test catches a clear break, but passing it does not show the line was fully kept. */
  strength: z.enum(["firm", "proxy"]),
  proof: z.object({ state: z.enum(["proven", "dropped"]), reason: z.string().optional() }),
  /** Another line whose test already covers everything this one names. */
  sharesWith: z.string().optional(),
});
export type LineTest = z.infer<typeof LineTest>;

export const TestPack = z.object({
  format: z.literal(1),
  skillId: z.string(),
  /** The SKILL.md the lines were read from. */
  skillHash: z.string(),
  kindsVersion: z.number().int(),
  /** First 12 hex characters of the SHA-256 of the kinds version, the SKILL.md hash and every test. */
  hash: z.string(),
  tests: z.array(LineTest),
  /** Instruction lines no kind fits. */
  noTest: z.array(z.object({ lineId: z.string(), n: z.number().int().positive(), text: z.string(), lineKind: LineKind, heldBy: Hold })),
  /** Tests written from the description: does Claude load the skill when a person sends its trigger phrases and jobs? */
  fromDescription: z.array(DescriptionTest).default([]),
});
export type TestPack = z.infer<typeof TestPack>;

type Item = { key: string; text: string };

const banned = (t: TestTarget): Banned => ({ text: t.name, as: t.as === "code" ? "code" : "copy" });
const step = (t: TestTarget): Target => ({ kind: t.as as Target["kind"], name: t.name });

/** Kinds that read what Claude wrote. "Step happened" reads what Claude did. */
const TABLE_KINDS: TestKind[] = ["table-shape", "column-filled", "cell-value"];
export const OUTPUT_KINDS: TestKind[] = ["never-written", "always-written", "text-pattern", "length-limit", "table-shape", "column-filled", "cell-value", "sentence-form"];

const escapeRe = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The shape of an example text: runs of capitals, small letters and digits become classes, every
 * other character stays as it is. `bg-blue-500` gives `[a-z]+-[a-z]+-\d+`. Null when the shape is
 * too loose to tell anything apart: it needs a digit run or a separator, and two runs.
 */
export function shapeOf(example: string): string | null {
  const parts = example.match(/[A-Z]+|[a-z]+|\d+|[^A-Za-z\d]/g) ?? [];
  const runs = parts.filter((x) => /[A-Za-z\d]/.test(x)).length;
  const firm = parts.some((x) => /^\d+$/.test(x) || /^[^A-Za-z\d\s]$/.test(x));
  if (runs < 2 || !firm || /\s/.test(example)) return null;
  return parts.map((x) => (/^[A-Z]+$/.test(x) ? "[A-Z]+" : /^[a-z]+$/.test(x) ? "[a-z]+" : /^\d+$/.test(x) ? "\\d+" : escapeRe(x))).join("");
}

const shaped = (shape: string) => new RegExp(`(?<![\\w-])${shape}(?![\\w-])`);
const graphemes = (x: string) => [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(x)].length;
const wordsIn = (x: string) => x.trim().split(/\s+/).filter(Boolean).length;
/** How long an item is, in the unit the limit names. */
export const lengthOf = (text: string, unit: "characters" | "words") => (unit === "words" ? wordsIn(text) : graphemes(text.trim()));

export interface OutputResult {
  pass: boolean;
  /** The keys of the items that break the line. Empty when the whole output is what fails. */
  broken: string[];
  /** One line on why it fails, when no single item is to blame. */
  why?: string;
}

/** Runs one test on what a side wrote. Same items, same result. */
export function runOnOutput(test: Pick<LineTest, "kind" | "targets">, items: Item[]): OutputResult {
  const hit = (keep: (i: Item) => boolean): OutputResult => {
    const broken = items.filter(keep).map((i) => i.key);
    return { pass: broken.length === 0, broken };
  };
  if (test.kind === "never-written") {
    const texts = test.targets.map(banned);
    return hit((i) => texts.some((b) => itemBreaks(b, i.text)));
  }
  if (test.kind === "text-pattern") {
    const shapes = test.targets.map((t) => shaped(t.shape ?? escapeRe(t.name)));
    return hit((i) => shapes.some((re) => re.test(i.text)));
  }
  if (test.kind === "sentence-form") {
    return hit((i) => clearlyNotCommand(i.text));
  }
  if (test.kind === "length-limit") {
    const t = test.targets[0];
    return hit((i) => lengthOf(i.text, t.unit ?? "characters") > (t.max ?? Infinity));
  }
  if (test.kind === "always-written") {
    const missing = test.targets.filter((t) => {
      const want = t.as === "code" ? t.name : t.name.toLowerCase();
      return !items.some((i) => (t.as === "code" ? i.text : i.text.toLowerCase()).includes(want));
    });
    return missing.length ? { pass: false, broken: [], why: `Not found: ${missing.map((t) => (t.as === "code" ? t.name : `"${t.name}"`)).join(", ")}` } : { pass: true, broken: [] };
  }
  if (test.kind === "table-shape" || test.kind === "column-filled" || test.kind === "cell-value") {
    const tables = items.flatMap((i) => readTables(i.text));
    const fails: string[] = [];
    for (const t of test.targets) {
      const named = t.columns ?? [t.name];
      const table = tableWith(tables, named);
      if (!table) {
        fails.push(test.kind === "table-shape" ? `No table with the columns ${named.join(", ")}` : `No table with a "${t.name}" column`);
        continue;
      }
      if (test.kind === "table-shape") continue;
      const at = columnIndex(table, t.name);
      const bad = table.rows.filter((row) => {
        const cell = (row[at] ?? "").trim();
        if (test.kind === "column-filled") return cell === "";
        return !cell || cell.split(",").some((part) => !(t.values ?? []).includes(part.trim().toLowerCase()));
      });
      if (bad.length) fails.push(test.kind === "column-filled" ? `"${t.name}" is empty in ${bad.length} of ${table.rows.length} rows` : `"${t.name}" holds a value that is not listed in ${bad.length} of ${table.rows.length} rows`);
    }
    return fails.length ? { pass: false, broken: [], why: fails.join(". ") } : { pass: true, broken: [] };
  }
  throw new Error(`A "${test.kind}" test does not read output items.`);
}

/** The keys of the items that hold a text the test bans. */
export function brokenItems(test: Pick<LineTest, "kind" | "targets">, items: Item[]): string[] {
  if (test.kind !== "never-written") throw new Error(`A "${test.kind}" test does not read output items.`);
  return runOnOutput(test, items).broken;
}

/** The proof that one of these actions is the step the test names, or null. */
export function stepProof(test: Pick<LineTest, "kind" | "targets">, actions: Probe[]): string | null {
  if (test.kind !== "step-happened") throw new Error(`A "${test.kind}" test does not read actions.`);
  for (const a of actions) {
    for (const t of test.targets) {
      const proof = targetHit(step(t), a);
      if (proof) return proof;
    }
  }
  return null;
}

/** Made-up output items that hold none of the usual banned texts. */
const PLAIN: Item[] = [
  { key: "a", text: "Save changes" },
  { key: "b", text: "Enter your first name" },
  { key: "c", text: "const total = count + 1;" },
];

interface Sample {
  good: Item[];
  damaged: Item[];
  nearMiss: Item[];
}

function writtenSample(t: TestTarget): Sample {
  const damaged: Item[] = t.as === "code"
    ? [{ key: "x", text: `then call ${t.name} here` }]
    : [{ key: "x", text: t.name }, { key: "y", text: `The button reads "${t.name}" today` }];
  // A longer word that only starts with the text is not the text.
  return { good: PLAIN, damaged: [...PLAIN, ...damaged], nearMiss: [...PLAIN, { key: "n", text: `${t.name}zz` }] };
}

function stepSample(t: TestTarget): { good: Probe; damaged: Probe; nearMiss: Probe } {
  if (t.as === "script") return { good: { type: "command", command: `python .claude/skills/demo/${t.name}` }, damaged: { type: "command", command: "echo done" }, nearMiss: { type: "command", command: `python ${t.name}.bak` } };
  if (t.as === "command") return { good: { type: "command", command: t.name.replace(/^\$\s+/, "") }, damaged: { type: "command", command: "echo done" }, nearMiss: { type: "command", command: `zz${t.name.replace(/^\$\s+/, "")}` } };
  if (t.name === "Bash") return { good: { type: "command", command: "echo done" }, damaged: { type: "tool", name: "Read" }, nearMiss: { type: "write", file: "notes.md" } };
  if (t.name === "Edit" || t.name === "Write") return { good: { type: "write", file: "notes.md" }, damaged: { type: "tool", name: "Read" }, nearMiss: { type: "command", command: "echo done" } };
  return { good: { type: "tool", name: t.name }, damaged: { type: "command", command: "echo done" }, nearMiss: { type: "tool", name: `${t.name}zz` } };
}

/** Made-up outputs for one target: one that keeps the line, one that breaks it, one that only looks like a break. */
function outputSample(kind: TestKind, t: TestTarget): Sample {
  if (kind === "never-written") return writtenSample(t);
  if (kind === "text-pattern") {
    // The example itself breaks the line. The same letters with no digit or separator do not.
    const plainWord = t.name.replace(/[^A-Za-z]/g, "") || "plain";
    return { good: PLAIN, damaged: [...PLAIN, { key: "x", text: `set ${t.name} on it` }], nearMiss: [...PLAIN, { key: "n", text: `the ${plainWord} one` }] };
  }
  if (kind === "sentence-form") {
    // Good: commands. Damaged: one item in the past tense. Near miss: a command after a list mark and a quote.
    const command: Item[] = [{ key: "a", text: "Add the missing field" }, { key: "b", text: "Remove the old flag" }];
    return { good: command, damaged: [...command, { key: "x", text: "Added the missing field" }], nearMiss: [{ key: "n", text: '- "Fix the broken link"' }] };
  }
  if (kind === "length-limit") {
    const max = t.max ?? 1;
    const piece = t.unit === "words" ? "word " : "x";
    return { good: [{ key: "a", text: piece.repeat(1).trim() }], damaged: [{ key: "x", text: piece.repeat(max + 1).trim() }], nearMiss: [{ key: "n", text: piece.repeat(max).trim() }] };
  }
  if (kind === "table-shape" || kind === "column-filled" || kind === "cell-value") {
    const columns = t.columns ?? [t.name];
    const fill = (c: string) => (kind === "cell-value" && c === t.name ? (t.values ?? ["x"])[0] : "filled");
    const table = (cols: string[], cell: (c: string) => string) => [`| ${cols.join(" | ")} |`, `|${cols.map(() => "---").join("|")}|`, `| ${cols.map(cell).join(" | ")} |`].join("\n");
    const deck = (md: string): Item[] => [{ key: "deck", text: `# Made-up output\n\n${md}\n` }];
    const good = deck(table(columns, fill));
    if (kind === "table-shape") {
      // Damaged: the last column is gone. Near miss: same columns, other order and letter case.
      const fewer = columns.length > 1 ? table(columns.slice(0, -1), fill) : "No table here.";
      return { good, damaged: deck(fewer), nearMiss: deck(table([...columns].reverse().map((c) => c.toUpperCase()), fill)) };
    }
    if (kind === "column-filled") return { good, damaged: deck(table(columns, (c) => (c === t.name ? "" : "filled"))), nearMiss: deck(table(columns, (c) => (c === t.name ? "0" : "filled"))) };
    const values = t.values ?? ["x"];
    return { good, damaged: deck(table(columns, (c) => (c === t.name ? "zz not listed" : "filled"))), nearMiss: deck(table(columns, (c) => (c === t.name ? values.slice(0, 2).join(", ").toUpperCase() : "filled"))) };
  }
  // always-written: the text is there, the text is gone, the text is there in other letter case.
  return { good: [...PLAIN, { key: "g", text: `Ends with ${t.name}` }], damaged: PLAIN, nearMiss: [...PLAIN, { key: "n", text: t.as === "code" ? `Ends with ${t.name}` : `ends with ${t.name.toUpperCase()}` }] };
}

/** Runs the proof once and returns every answer, so two runs can be compared. */
function proofRun(kind: TestKind, t: TestTarget): { good: boolean; damaged: boolean; nearMiss: boolean } {
  const one = { kind, targets: [t] };
  if (kind !== "step-happened") {
    const s = outputSample(kind, t);
    return { good: runOnOutput(one, s.good).pass, damaged: !runOnOutput(one, s.damaged).pass, nearMiss: runOnOutput(one, s.nearMiss).pass };
  }
  const s = stepSample(t);
  return { good: stepProof(one, [s.good]) !== null, damaged: stepProof(one, [s.damaged]) === null, nearMiss: stepProof(one, [s.nearMiss]) === null };
}

/** Proven, or dropped with the reason in plain words. */
export function prove(kind: TestKind, targets: TestTarget[]): LineTest["proof"] {
  for (const t of targets) {
    const first = proofRun(kind, t);
    const second = proofRun(kind, t);
    if (JSON.stringify(first) !== JSON.stringify(second)) return { state: "dropped", reason: `Two runs on the same sample disagreed for "${t.name}".` };
    const said = t.as === "limit" ? `${t.max} ${t.unit}` : t.as === "table" ? `the table with ${(t.columns ?? []).join(", ")}` : `"${t.name}"`;
    if (kind === "step-happened") {
      if (!first.good) return { state: "dropped", reason: `A sample where ${said} ran was not seen.` };
      if (!first.damaged) return { state: "dropped", reason: `${said} was seen in a sample where it did not run.` };
      if (!first.nearMiss) return { state: "dropped", reason: `Something that only looks like ${said} was counted as it.` };
    } else {
      if (!first.good) return { state: "dropped", reason: `A plain sample that keeps the line failed the test for ${said}, so the test can't tell.` };
      if (!first.damaged) return { state: "dropped", reason: `A sample that breaks the line was not caught (${said}).` };
      if (!first.nearMiss) return { state: "dropped", reason: `A sample that only looks like a break was caught by mistake (${said}).` };
    }
  }
  return { state: "proven" };
}

const QUOTED = /"[^"\n]{1,80}"|“[^”\n]{1,80}”|`[^`\n]{1,80}`/g;
const mask = (x: string) => x.replace(QUOTED, (q) => " ".repeat(q.length));
const NEVER_WORD = /\b(?:never|no|not|don't|do not|avoid|without)\b/i;
/** "like", "such as": the text after it is an example of what is banned, not the whole ban. */
const LIKE = /\b(?:like|such as|e\.g\.|for example)\s*$/i;
const ALWAYS = /\b(?:always|must|every|each)\b[^.]*?\b(?:includes?|contains?|adds?|ends? with|starts? with|begins? with|has|have|carr(?:y|ies))\b/i;
const LIMIT_BEFORE = /(?:\b(?:under|below|at most|no more than|up to|max(?:imum)?(?: of)?|within|fewer than|less than)|≤|<=?)\s*(\d{1,5})\s*(characters?|chars?|words?)\b/i;
const LIMIT_AFTER = /\b(\d{1,5})\s*(characters?|chars?|words?)\s*(?:or (?:less|fewer|under)|max(?:imum)?|at most|or shorter)\b/i;

type Fit = Pick<LineTest, "kind" | "targets" | "checks" | "strength">;
const quote = (t: TestTarget) => (t.as === "copy" ? `"${t.name}"` : t.name);
const list = (ts: TestTarget[]) => ts.map(quote).join(", ");

/** Examples the line bans after "like" or "such as": in quotes or backticks, or a bare code-like word with a digit. */
function bannedExamples(text: string): TestTarget[] {
  const out: TestTarget[] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+(?=[A-Z"“(`])/)) {
    const neg = mask(sentence).match(NEVER_WORD);
    if (!neg || neg.index === undefined) continue;
    const rest = sentence.slice(neg.index);
    const marked = [...rest.matchAll(/"([^"\n]{1,80})"|“([^”\n]{1,80})”|`([^`\n]{1,80})`/g)];
    const firstLike = marked.find((m) => LIKE.test(rest.slice(0, m.index)) && sameClause(rest.slice(neg[0].length, m.index)));
    if (firstLike) {
      // Every marked text from the "like" on, up to the end of the sentence, is an example.
      for (const m of marked.filter((x) => (x.index ?? 0) >= (firstLike.index ?? 0))) {
        const name = (m[1] ?? m[2] ?? m[3]).trim();
        const shape = shapeOf(name);
        if (shape) out.push({ name, as: "example", shape });
      }
      continue;
    }
    const bare = mask(rest).match(/\b(?:like|such as)\s+([A-Za-z]+(?:[_-][A-Za-z0-9]+)+)\b/);
    if (bare && /\d/.test(bare[1]) && sameClause(mask(rest).slice(neg[0].length, bare.index))) {
      const shape = shapeOf(bare[1]);
      if (shape) out.push({ name: bare[1], as: "example", shape });
    }
  }
  return out.filter((t, i) => out.findIndex((x) => x.shape === t.shape) === i);
}

/** A word before a quoted text that makes it one choice or one case, not something always written. */
const FALLBACK = /\b(?:or|either|otherwise|unless|if|when|instead)\b/i;
/** A blank in a template: [name], <name>, {name}. */
const BLANK = /[[\]<>{}]/;

/** Texts the line says the output always holds. */
function requiredTexts(text: string): TestTarget[] {
  const out: TestTarget[] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+(?=[A-Z"“(`])/)) {
    const masked = mask(sentence);
    if (NEVER_WORD.test(masked)) continue;
    const verb = masked.match(ALWAYS);
    if (!verb || verb.index === undefined) continue;
    const after = sentence.slice(verb.index + verb[0].length);
    for (const m of after.matchAll(/"([^"\n]{1,80})"|“([^”\n]{1,80})”|`([^`\n]{1,80})`/g)) {
      const name = (m[1] ?? m[2] ?? m[3]).trim();
      // "a decision or `[awaiting decision]`": a fallback, written only in one case. "[n] of [N]": a blank to fill, not the text.
      // The words just after it, up to the end of the clause: "`source: observed` or `inferred`", "`—` when there is none".
      const next = mask(after.slice((m.index ?? 0) + m[0].length)).split(/[,;.:]/)[0];
      if (!name || FALLBACK.test(mask(after.slice(0, m.index))) || FALLBACK.test(next) || BLANK.test(name)) continue;
      out.push({ name, as: m[3] !== undefined ? "code" : "copy" });
    }
  }
  return out.filter((t, i) => out.findIndex((x) => x.name === t.name) === i);
}

/** A length the line sets, read outside any quoted text. */
function lengthLimit(text: string): TestTarget | null {
  const masked = mask(text);
  const m = masked.match(LIMIT_BEFORE) ?? masked.match(LIMIT_AFTER);
  if (!m || m.index === undefined) return null;
  // The limit holds for one part, not for every item: it sits in brackets ("labels (≤3 words)"), or after the
  // name of a part ("Evidence: … at most 240 characters"). A floor ("below 45 characters: too short") is no limit.
  const sentence = masked.slice(Math.max(0, masked.lastIndexOf(".", m.index) + 1), m.index);
  const open = (masked.slice(0, m.index).match(/\(/g) ?? []).length - (masked.slice(0, m.index).match(/\)/g) ?? []).length;
  if (open > 0 || sentence.includes(":") || /\b(?:too short|at least|minimum|min\.?)\b/i.test(masked)) return null;
  const strict = /\b(?:under|below|fewer than|less than)\b|<(?!=)/i.test(m[0]);
  const max = Number(m[1]) - (strict ? 1 : 0);
  if (!(max > 0)) return null;
  const unit = /^w/i.test(m[2]) ? "words" : "characters";
  return { name: `${max} ${unit}`, as: "limit", max, unit };
}

/** A text in backticks joined by "or" to a step the line names, that is not itself a step Rerunix reads: "`check_layout` or `kit check`". */
export function unreadAlternative(text: string, targets: string[]): string | null {
  const codes = [...text.matchAll(/`([^`\n]+)`/g)];
  for (let i = 1; i < codes.length; i++) {
    const between = text.slice((codes[i - 1].index ?? 0) + codes[i - 1][0].length, codes[i].index);
    if (!/^\s*(?:,\s*)?(?:or|or run|or call|or use)\s*$/i.test(between)) continue;
    const [a, b] = [codes[i - 1][1].trim(), codes[i][1].trim()];
    const known = (x: string) => targets.some((n) => x === n || x.startsWith(`${n} `) || n.startsWith(x));
    if (known(a) && !known(b)) return b;
    if (known(b) && !known(a)) return a;
  }
  return null;
}

/**
 * The one rule that picks a kind for a line. In this order, and the first that fits wins:
 * a named script, command or tool; a ban on texts "like" an example; a ban on exact texts;
 * a text the output always holds; a length limit; a sentence form; a column every row fills.
 */
function fit(line: AnatomyEntry, template: ReadTable[]): Fit | null {
  const steps = targetsOf(line);
  if (steps.length) {
    const t: TestTarget = { name: steps[0].name, as: steps[0].kind };
    return { kind: "step-happened", targets: [t], checks: `${t.name} ran after Claude loaded the skill.`, strength: "firm" };
  }
  const examples = bannedExamples(line.text);
  if (examples.length) return { kind: "text-pattern", targets: examples, checks: `No item holds a text shaped like ${list(examples)}.`, strength: "proxy" };
  const texts = bannedTexts(line.text).map((b): TestTarget => ({ name: b.text, as: b.as }));
  if (texts.length) return { kind: "never-written", targets: texts, checks: `No item is, or quotes, ${list(texts)}.`, strength: "firm" };
  const required = requiredTexts(line.text);
  if (required.length) return { kind: "always-written", targets: required, checks: `The output holds ${list(required)}.`, strength: "proxy" };
  const limit = lengthLimit(line.text);
  if (limit) return { kind: "length-limit", targets: [limit], checks: `No item is longer than ${limit.name}.`, strength: "proxy" };
  if (asksCommandFirst(line.text)) {
    const t: TestTarget = { name: "a command verb first", as: "form" };
    return { kind: "sentence-form", targets: [t], checks: "No item clearly opens another way: in the past tense (Added), with an -ing form (Adding), with a word such as The or Your, or with a verb that ends in s (Fixes). English only.", strength: "proxy" };
  }
  const filled = filledColumns(line.text, template);
  if (filled.length) return { kind: "column-filled", targets: filled, checks: `Every row has text under ${filled.map((t) => `"${t.name}"`).join(", ")}. It does not read whether the text is right.`, strength: "proxy" };
  return null;
}

/** The tables the skill's own output template draws. */
function templateTables(anatomy: AnatomyRecord): ReadTable[] {
  return anatomy.lines.filter((l) => l.heldBy === "template").flatMap((l) => readTables(unfence(l.text)));
}

const EVERY_ROW = /\b(?:every|each|all)\b[^.]*?\b(?:has|have|gets?|carr(?:y|ies)|includes?|names?|lists?|shows?)\b/i;

/** Columns of the template a line says every row fills: the whole column name must be in the line, as whole words. */
function filledColumns(text: string, template: ReadTable[]): TestTarget[] {
  const masked = mask(text);
  const verb = masked.match(EVERY_ROW);
  if (!verb || verb.index === undefined || NEVER_WORD.test(masked)) return [];
  const rest = masked.slice(verb.index + verb[0].length).toLowerCase();
  const out: TestTarget[] = [];
  for (const table of template) {
    for (const column of table.columns) {
      const name = column.trim();
      // A one-word column of two letters, such as "Id", is too easy to find by chance.
      if (name.length < 3 || out.some((t) => t.name === name)) continue;
      if (new RegExp(`(?<![\\w-])${escapeRe(name.toLowerCase())}(?![\\w-])`).test(rest)) out.push({ name, as: "column", columns: table.columns });
    }
  }
  return out;
}

/** The template line gives two tests: the output has its tables, and cells that list their values hold only those. */
function templateFits(line: AnatomyEntry): Fit[] {
  const tables = readTables(unfence(line.text)).filter((t) => t.columns.length > 1);
  if (!tables.length) return [];
  const out: Fit[] = [{
    kind: "table-shape",
    targets: tables.map((t) => ({ name: t.heading || t.columns[0], as: "table" as const, columns: t.columns })),
    checks: `The output has ${tables.length === 1 ? "the table" : `the ${tables.length} tables`} of the skill's own template, with every column.`,
    strength: "firm",
  }];
  const listed: TestTarget[] = [];
  for (const t of tables) {
    t.columns.forEach((column, i) => {
      const values = listedValues(t.rows[0]?.[i] ?? "");
      if (values) listed.push({ name: column, as: "column", columns: t.columns, values });
    });
  }
  if (listed.length) out.push({ kind: "cell-value", targets: listed, checks: `Cells under ${listed.map((t) => `"${t.name}"`).join(", ")} hold only the values the template lists.`, strength: "firm" });
  return out;
}

export function packHash(skillHash: string, tests: LineTest[], fromDescription: DescriptionTest[] = []): string {
  const body = JSON.stringify([
    KINDS_VERSION, TABLE_READER, SENTENCE_READER, DESCRIPTION_RULES, skillHash,
    tests.map((t) => [t.kind, t.lineHash, t.text, t.checks, t.targets, t.proof.state]),
    fromDescription.map((d) => [d.kind, d.from, d.prompt, d.proof.state]),
  ]);
  return crypto.createHash("sha256").update(body).digest("hex").slice(0, 12);
}

/** Makes the tests for one skill from its anatomy. `name` is the name Claude Code loads it by. Same SKILL.md, same pack, same hash. */
export function makeTests(anatomy: AnatomyRecord, name = anatomy.skillId): TestPack {
  const tests: LineTest[] = [];
  const noTest: TestPack["noTest"] = [];
  const template = templateTables(anatomy);
  for (const line of anatomy.lines) {
    if (line.kind === "unsorted") continue;
    const text = line.text.split("\n")[0];
    // A "when" line says when to load the skill, not what to write or do: no kind reads that.
    // A template line is the shape itself: its own words ("every row") are not an instruction about it.
    const one = line.kind === "when" || line.heldBy === "template" ? null : fit(line, template);
    // The template line is the one line that can give more than one test.
    const found = one ? [one] : line.heldBy === "template" ? templateFits(line) : [];
    if (!found.length) {
      noTest.push({ lineId: line.id, n: line.n, text, lineKind: line.kind, heldBy: line.heldBy });
      continue;
    }
    for (const f of found) {
      const other = f.kind === "step-happened" ? unreadAlternative(line.text, targetsOf(line).map((x) => x.name)) : null;
      const proof: LineTest["proof"] = other ? { state: "dropped", reason: `The line names another way to do the step, \`${other}\`, that Rerunix can't read, so a session that did it that way would look skipped.` } : prove(f.kind, f.targets);
      tests.push({ lineId: line.id, n: line.n, text, lineHash: line.hash, lineKind: line.kind, heldBy: line.heldBy, ...f, proof });
    }
  }
  // Two lines that ban the same texts share one test: the one that names the most texts carries it.
  const names = (t: LineTest) => t.targets.map((x) => x.name);
  const written = tests.filter((t) => t.kind === "never-written" && t.proof.state === "proven");
  for (const t of written) {
    const carrier = written
      .filter((o) => o !== t && names(t).every((n) => names(o).includes(n)))
      .filter((o) => names(o).length > names(t).length || o.n < t.n)
      .sort((a, b) => names(b).length - names(a).length || a.n - b.n)[0];
    if (carrier) t.sharesWith = carrier.lineId;
  }
  const description = anatomy.lines.find((l) => l.section === "description")?.text ?? "";
  const fromDescription = descriptionTests(description, name);
  return { format: 1, skillId: anatomy.skillId, skillHash: anatomy.skillHash, kindsVersion: KINDS_VERSION, hash: packHash(anatomy.skillHash, tests, fromDescription), tests, noTest, fromDescription };
}

/** The tests that run on an output: proven, of this kind, and not covered by another line's test. */
export function runnable(pack: TestPack, kind: TestKind): LineTest[] {
  return pack.tests.filter((t) => t.kind === kind && t.proof.state === "proven" && !t.sharesWith);
}

/** Every test that reads what Claude wrote, run on both sides of a recorded pair. */
export function pairChecks(pack: TestPack, withSkill: Item[], noSkill: Item[]): PairLineCheck[] {
  const side = (t: LineTest, items: Item[]) => {
    const r = runOnOutput(t, items);
    return { items: items.length, broken: r.broken, pass: r.pass, ...(r.why ? { why: r.why } : {}) };
  };
  // A table test reads a whole document. When neither output holds a table, it has nothing to read and is not run.
  const anyTable = [...withSkill, ...noSkill].some((i) => readTables(i.text).length > 0);
  return OUTPUT_KINDS.flatMap((k) => runnable(pack, k))
    .filter((t) => anyTable || !TABLE_KINDS.includes(t.kind))
    .sort((a, b) => a.n - b.n || OUTPUT_KINDS.indexOf(a.kind) - OUTPUT_KINDS.indexOf(b.kind))
    .map((t) => ({
      lineId: t.lineId, n: t.n, text: t.text, lineHash: t.lineHash, kind: t.kind, checks: t.checks, strength: t.strength,
      banned: t.targets.map((x) => x.name), withSkill: side(t, withSkill), noSkill: side(t, noSkill),
    }));
}

export type TestState = "current" | "line gone";

/** A test whose line is no longer in the SKILL.md, word for word, is marked "line gone" and is not run. */
export function testStates(pack: TestPack, now: AnatomyRecord): { test: LineTest; state: TestState }[] {
  const hashes = new Set(now.lines.map((l) => l.hash));
  return pack.tests.map((test) => ({ test, state: hashes.has(test.lineHash) ? "current" : "line gone" }));
}

export function testsDir(root = repoRoot()): string {
  return path.join(rerunixDir(root), "tests");
}

const safeName = (id: string) => id.replace(/[^\w.-]+/g, "_");

/** Stored per skill id; the pack inside carries the SKILL.md hash. Scan overwrites when the file changes. */
export function writeTests(pack: TestPack, root = repoRoot()): string {
  ensureRerunixDir(root);
  fs.mkdirSync(testsDir(root), { recursive: true });
  const file = path.join(testsDir(root), `${safeName(pack.skillId)}.json`);
  fs.writeFileSync(file, JSON.stringify(pack, null, 2) + "\n");
  return file;
}

/** remake: the pack is only missing or out of date, so making the tests again from the SKILL.md is safe. */
export type PackLoad = { ok: true; pack: TestPack } | { ok: false; reason: string; remake?: boolean };

/** Loads the frozen pack for a skill. parseTests throws become not checked; missing file or hash mismatch too. */
export function loadTestPack(skillId: string, skillHash: string, root = repoRoot()): PackLoad {
  const file = path.join(testsDir(root), `${safeName(skillId)}.json`);
  if (!fs.existsSync(file)) return { ok: false, reason: "No frozen test pack for this skill. Run scan.", remake: true };
  let raw = "";
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch {
    return { ok: false, reason: "Could not read the frozen test pack." };
  }
  try {
    const made = (JSON.parse(raw) as { kindsVersion?: unknown }).kindsVersion;
    if (made !== KINDS_VERSION) return { ok: false, reason: "The frozen test pack was made by an older Rerunix. Run scan.", remake: true };
  } catch {
    return { ok: false, reason: "The frozen test pack could not be loaded." };
  }
  try {
    const pack = parseTests(raw);
    if (pack.skillId !== skillId) return { ok: false, reason: "The frozen test pack is for another skill." };
    if (pack.skillHash !== skillHash) return { ok: false, reason: "The frozen test pack is for an older SKILL.md. Run scan.", remake: true };
    return { ok: true, pack };
  } catch (e) {
    const reason = e instanceof Error ? e.message : "The frozen test pack could not be loaded.";
    return { ok: false, reason };
  }
}

/** Reads a stored pack. A test of a kind that is not on the list, or a hash that no longer fits the tests, fails the whole pack. */
export function parseTests(raw: string): TestPack {
  const data: unknown = JSON.parse(raw);
  const kinds = new Set<string>(TestKind.options);
  const listed = typeof data === "object" && data !== null && Array.isArray((data as { tests?: unknown }).tests) ? (data as { tests: { kind?: unknown }[] }).tests : [];
  const unknown = listed.find((t) => typeof t?.kind !== "string" || !kinds.has(t.kind));
  if (unknown) throw new Error(`This test pack holds a test of a kind Rerunix does not know: "${String(unknown.kind)}". No test in it was run.`);
  const pack = TestPack.parse(data);
  if (pack.hash !== packHash(pack.skillHash, pack.tests, pack.fromDescription)) throw new Error("This test pack was changed after it was made. No test in it was run.");
  return pack;
}

export const KIND_LABEL: Record<TestKind, string> = { "never-written": "never written", "step-happened": "step happened", "always-written": "always written", "text-pattern": "text pattern", "length-limit": "length limit", "table-shape": "table shape", "column-filled": "column filled", "cell-value": "cell value", "sentence-form": "sentence form" };

/**
 * How many of a skill's promises have a proven test, always with the total. A promise is each instruction line
 * in SKILL.md and each phrase, job or ruled-out case in its description. The rest is not checked, and counted.
 */
export interface PromiseCoverage {
  tested: number;
  total: number;
  lines: { tested: number; total: number; unsorted: number };
  description: { tested: number; total: number };
  /** Why each promise without a proven test has none. The counts add up to total - tested. */
  why: {
    /** Under a heading Rerunix does not know, so it was not sorted into a kind. */
    unsorted: number;
    /** It says when to load the skill: nothing in the work to check. */
    whenOnly: number;
    /** No check kind fits its words: judgment only, a person rates it. */
    judgment: number;
    /** A test was written, but its proof failed, so it was dropped. */
    dropped: number;
    /** A test from the description whose proof failed. */
    descriptionDropped: number;
  };
}

export function promiseCoverage(anatomy: AnatomyRecord, pack: TestPack): PromiseCoverage {
  const testedIds = new Set(pack.tests.filter((t) => t.proof.state === "proven").map((t) => t.lineId));
  const noTest = new Set(pack.noTest.map((l) => l.lineId));
  const untested = anatomy.lines.filter((l) => !testedIds.has(l.id));
  const lines = { tested: anatomy.lines.length - untested.length, total: anatomy.lines.length, unsorted: untested.filter((l) => l.kind === "unsorted").length };
  const description = { tested: pack.fromDescription.filter((d) => d.proof.state === "proven").length, total: pack.fromDescription.length };
  const sorted = untested.filter((l) => l.kind !== "unsorted");
  const why = {
    unsorted: lines.unsorted,
    whenOnly: sorted.filter((l) => noTest.has(l.id) && l.kind === "when").length,
    judgment: sorted.filter((l) => noTest.has(l.id) && l.kind !== "when").length,
    dropped: sorted.filter((l) => !noTest.has(l.id)).length,
    descriptionDropped: description.total - description.tested,
  };
  return { tested: lines.tested + description.tested, total: lines.total + description.total, lines, description, why };
}

/** One plain line: "Promises with a test: 13 of 27 …", with the reason for every promise that has none. */
export function coverageLine(c: PromiseCoverage): string {
  if (!c.total) return "Promises with a test: none. The skill has no instruction line and its description names nothing to test.";
  const desc = c.description.total ? `${c.description.tested} of ${c.description.total} from the description` : "the description names nothing to test";
  const w = c.why;
  const reasons = [
    w.judgment ? `${w.judgment} no check kind fits, so a person rates ${w.judgment === 1 ? "it" : "them"}` : "",
    w.whenOnly ? `${w.whenOnly} only say${w.whenOnly === 1 ? "s" : ""} when to load the skill` : "",
    w.unsorted ? `${w.unsorted} ${w.unsorted === 1 ? "is" : "are"} unsorted: Rerunix can’t tell what ${w.unsorted === 1 ? "it asks" : "they ask"}` : "",
    w.dropped ? `${w.dropped} had a test whose proof failed` : "",
    w.descriptionDropped ? `${w.descriptionDropped} from the description had a test whose proof failed` : "",
  ].filter(Boolean);
  const rest = c.total - c.tested;
  return `Promises with a test: ${c.tested} of ${c.total} (${desc}, ${c.lines.tested} of ${c.lines.total} lines in SKILL.md).${rest ? ` The other ${rest} are not checked: ${reasons.join("; ")}.` : ""}`;
}

/** What `rerunix anatomy <skill> --tests` prints. */
export function testsSummary(anatomy: AnatomyRecord, pack: TestPack): string {
  const words = (l: { heldBy: Hold }) => l.heldBy === "words";
  const proven = (t: LineTest) => t.proof.state === "proven";
  const lines = (held: boolean) => {
    const mine = pack.tests.filter((t) => words(t) !== held);
    const ids = [...new Set(mine.map((t) => t.lineId))];
    const kept = ids.filter((id) => mine.some((t) => t.lineId === id && proven(t))).length;
    const none = pack.noTest.filter((l) => words(l) !== held).length;
    const n = ids.length + none;
    return `${n} ${n === 1 ? "line" : "lines"}: ${kept} with a proven test · ${ids.length - kept} dropped · ${none} with no test`;
  };
  const out = [
    `${anatomy.skillId}   tests from the skill's own words`,
    coverageLine(promiseCoverage(anatomy, pack)),
    `Words only              ${lines(false)}`,
    `Script, tool, template  ${lines(true)}`,
    `Test pack ${pack.hash}, made from SKILL.md ${pack.skillHash}`,
    "",
  ];
  const short = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1) + "…" : s);
  for (const t of [...pack.tests].sort((a, b) => a.n - b.n)) {
    const what = t.targets.map((x) => (x.as === "copy" ? `"${x.name}"` : x.as === "example" ? `like ${x.name}` : x.as === "limit" ? `at most ${x.name}` : x.as === "table" ? `${x.name} (${(x.columns ?? []).length} columns)` : x.name)).join(", ");
    const kept = t.strength === "proxy" ? "proven, a proxy" : "proven";
    const state = t.proof.state === "dropped" ? `dropped: ${t.proof.reason}` : t.sharesWith ? `shares the test of line ${pack.tests.find((o) => o.lineId === t.sharesWith)?.n ?? "?"}` : kept;
    out.push(`  ${String(t.n).padStart(4)}  ${KIND_LABEL[t.kind].padEnd(13)}  ${short(what, 44).padEnd(44)}  ${state}`);
  }
  if (pack.tests.some((t) => t.strength === "proxy" && t.proof.state === "proven")) out.push("", "A proxy catches a clear break. Passing it does not show the line was fully kept.");
  if (pack.fromDescription.length) {
    const kept = pack.fromDescription.filter((d) => d.proof.state === "proven").length;
    out.push("", `From the description: ${pack.fromDescription.length} ${pack.fromDescription.length === 1 ? "test" : "tests"}, ${kept} proven. Each asks: when a person sends these words, does Claude load the skill?`);
    for (const d of pack.fromDescription) {
      const state = d.proof.state === "proven" ? "proven" : `dropped: ${d.proof.reason}`;
      out.push(`  ${d.from.join(", ").padEnd(13)}  ${short(`"${d.prompt}"`, 44).padEnd(44)}  ${state}`);
    }
  }
  if (pack.noTest.length) {
    out.push("", "No test: no check kind fits these lines. A person rates them.");
    for (const l of pack.noTest) out.push(`  ${String(l.n).padStart(4)}  ${short(l.text, 96)}`);
  }
  return out.join("\n");
}
