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
import { bannedTexts, targetHit, targetsOf, type Banned, type Probe, type Target } from "./observe";
import { itemBreaks } from "./pair-checks";
import { ensureRerunixDir, repoRoot, rerunixDir } from "./paths";

/** Goes up when a kind is added or the meaning of one changes. Part of every pack hash. */
export const KINDS_VERSION = 1;

/** The fixed list. A test of any other kind makes the whole pack fail to load. */
export const TestKind = z.enum(["never-written", "step-happened"]);
export type TestKind = z.infer<typeof TestKind>;

export const TestTarget = z.object({
  /** The text, command, script or tool, exactly as the line names it. */
  name: z.string().min(1),
  /** How the line names it: quoted copy, code, a script file, a command or a tool. */
  as: z.enum(["copy", "code", "script", "command", "tool"]),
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
});
export type TestPack = z.infer<typeof TestPack>;

type Item = { key: string; text: string };

const banned = (t: TestTarget): Banned => ({ text: t.name, as: t.as === "code" ? "code" : "copy" });
const step = (t: TestTarget): Target => ({ kind: t.as as Target["kind"], name: t.name });

/** The keys of the items that hold a text the test bans. */
export function brokenItems(test: Pick<LineTest, "kind" | "targets">, items: Item[]): string[] {
  if (test.kind !== "never-written") throw new Error(`A "${test.kind}" test does not read output items.`);
  const texts = test.targets.map(banned);
  return items.filter((i) => texts.some((b) => itemBreaks(b, i.text))).map((i) => i.key);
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

/** Runs the proof once and returns every answer, so two runs can be compared. */
function proofRun(kind: TestKind, t: TestTarget): { good: boolean; damaged: boolean; nearMiss: boolean } {
  const one = { kind, targets: [t] };
  if (kind === "never-written") {
    const s = writtenSample(t);
    return { good: brokenItems(one, s.good).length === 0, damaged: brokenItems(one, s.damaged).length > 0, nearMiss: brokenItems(one, s.nearMiss).length === 0 };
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
    if (kind === "never-written") {
      if (!first.good) return { state: "dropped", reason: `"${t.name}" is found in plain text that does not break the line, so the test can't tell.` };
      if (!first.damaged) return { state: "dropped", reason: `A sample that holds "${t.name}" was not caught.` };
      if (!first.nearMiss) return { state: "dropped", reason: `A longer word that starts with "${t.name}" was caught by mistake.` };
    } else {
      if (!first.good) return { state: "dropped", reason: `A sample where "${t.name}" ran was not seen.` };
      if (!first.damaged) return { state: "dropped", reason: `"${t.name}" was seen in a sample where it did not run.` };
      if (!first.nearMiss) return { state: "dropped", reason: `Something that only looks like "${t.name}" was counted as it.` };
    }
  }
  return { state: "proven" };
}

/** The one rule that picks a kind for a line. A line that names a script, command or tool gets a step test; else a line that bans a text gets a never-written test. */
function fit(line: AnatomyEntry): { kind: TestKind; targets: TestTarget[] } | null {
  const steps = targetsOf(line);
  if (steps.length) return { kind: "step-happened", targets: [{ name: steps[0].name, as: steps[0].kind }] };
  const texts = bannedTexts(line.text);
  if (texts.length) return { kind: "never-written", targets: texts.map((b) => ({ name: b.text, as: b.as })) };
  return null;
}

export function packHash(skillHash: string, tests: LineTest[]): string {
  const body = JSON.stringify([KINDS_VERSION, skillHash, tests.map((t) => [t.kind, t.lineHash, t.targets, t.proof.state])]);
  return crypto.createHash("sha256").update(body).digest("hex").slice(0, 12);
}

/** Makes the tests for one skill from its anatomy. Same SKILL.md, same pack, same hash. */
export function makeTests(anatomy: AnatomyRecord): TestPack {
  const tests: LineTest[] = [];
  const noTest: TestPack["noTest"] = [];
  for (const line of anatomy.lines) {
    if (line.kind === "unsorted") continue;
    const text = line.text.split("\n")[0];
    // A "when" line says when to load the skill, not what to write or do: no kind reads that.
    const found = line.kind === "when" ? null : fit(line);
    if (!found) {
      noTest.push({ lineId: line.id, n: line.n, text, lineKind: line.kind, heldBy: line.heldBy });
      continue;
    }
    tests.push({ lineId: line.id, n: line.n, text, lineHash: line.hash, lineKind: line.kind, heldBy: line.heldBy, ...found, proof: prove(found.kind, found.targets) });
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
  return { format: 1, skillId: anatomy.skillId, skillHash: anatomy.skillHash, kindsVersion: KINDS_VERSION, hash: packHash(anatomy.skillHash, tests), tests, noTest };
}

/** The tests that run on an output: proven, of this kind, and not covered by another line's test. */
export function runnable(pack: TestPack, kind: TestKind): LineTest[] {
  return pack.tests.filter((t) => t.kind === kind && t.proof.state === "proven" && !t.sharesWith);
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

/** Stored per SKILL.md hash: a changed SKILL.md gets a new file, the old one stays. Same input, same bytes. */
export function writeTests(pack: TestPack, root = repoRoot()): string {
  ensureRerunixDir(root);
  fs.mkdirSync(testsDir(root), { recursive: true });
  const file = path.join(testsDir(root), `${safeName(pack.skillId)}@${pack.skillHash}.json`);
  fs.writeFileSync(file, JSON.stringify(pack, null, 2) + "\n");
  return file;
}

/** Reads a stored pack. A test of a kind that is not on the list, or a hash that no longer fits the tests, fails the whole pack. */
export function parseTests(raw: string): TestPack {
  const data: unknown = JSON.parse(raw);
  const kinds = new Set<string>(TestKind.options);
  const listed = typeof data === "object" && data !== null && Array.isArray((data as { tests?: unknown }).tests) ? (data as { tests: { kind?: unknown }[] }).tests : [];
  const unknown = listed.find((t) => typeof t?.kind !== "string" || !kinds.has(t.kind));
  if (unknown) throw new Error(`This test pack holds a test of a kind Rerunix does not know: "${String(unknown.kind)}". No test in it was run.`);
  const pack = TestPack.parse(data);
  if (pack.hash !== packHash(pack.skillHash, pack.tests)) throw new Error("This test pack was changed after it was made. No test in it was run.");
  return pack;
}

const KIND_LABEL: Record<TestKind, string> = { "never-written": "never written", "step-happened": "step happened" };

/** What `rerunix anatomy <skill> --tests` prints. */
export function testsSummary(anatomy: AnatomyRecord, pack: TestPack): string {
  const words = (l: { heldBy: Hold }) => l.heldBy === "words";
  const proven = (t: LineTest) => t.proof.state === "proven";
  const wordTests = pack.tests.filter(words);
  const heldTests = pack.tests.filter((t) => !words(t));
  const wordLines = wordTests.length + pack.noTest.filter(words).length;
  const heldLines = heldTests.length + pack.noTest.filter((l) => !words(l)).length;
  const count = (n: number) => `${n} ${n === 1 ? "line" : "lines"}`;
  const out = [
    `${anatomy.skillId}   tests from the skill's own words`,
    `Words only              ${count(wordLines)}: ${wordTests.filter(proven).length} with a proven test · ${wordTests.filter((t) => !proven(t)).length} dropped · ${pack.noTest.filter(words).length} with no test`,
    `Script, tool, template  ${count(heldLines)}: ${heldTests.filter(proven).length} with a proven test · ${heldTests.filter((t) => !proven(t)).length} dropped · ${pack.noTest.filter((l) => !words(l)).length} with no test`,
    `Test pack ${pack.hash}, made from SKILL.md ${pack.skillHash}`,
    "",
  ];
  const short = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1) + "…" : s);
  for (const t of [...pack.tests].sort((a, b) => a.n - b.n)) {
    const what = t.targets.map((x) => (x.as === "copy" ? `"${x.name}"` : x.name)).join(", ");
    const state = t.proof.state === "dropped" ? `dropped: ${t.proof.reason}` : t.sharesWith ? `shares the test of line ${pack.tests.find((o) => o.lineId === t.sharesWith)?.n ?? "?"}` : "proven";
    out.push(`  ${String(t.n).padStart(4)}  ${KIND_LABEL[t.kind].padEnd(13)}  ${short(what, 44).padEnd(44)}  ${state}`);
  }
  if (pack.noTest.length) {
    out.push("", "No test: no check kind fits these lines. A person rates them.");
    for (const l of pack.noTest) out.push(`  ${String(l.n).padStart(4)}  ${short(l.text, 96)}`);
  }
  return out.join("\n");
}
