/**
 * Observe, harness layer 1: joins a skill's lines (anatomy) with what happened in this repo's
 * Claude Code sessions, and gives each line one of five states by fixed rule.
 *
 * Read only, no model, no network. No check is written for one skill: a check kind either fits a
 * line by rule, or the line "only says it".
 *
 * Check kinds so far:
 * - "step happened": the line names a command, a script or a tool. Did it run after the load?
 * - "never written": the line says never to write a quoted or code-marked text. Did Claude add it?
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { anatomyOfFile, type AnatomyEntry, type AnatomyRecord } from "./anatomy";
import { saveEvidence, type NewEvidence } from "./evidence";
import { repoRoot } from "./paths";
import { loadTestPack, makeTests, runOnOutput, type LineTest } from "./line-tests";
import { copyOf, readSessions, type Copy, type SessionEvent, type SessionRead } from "./sessions";

export type LineState = "followed" | "broken" | "skipped" | "did-not-come-up";

export interface ObservedSkill {
  id: string;
  name: string;
  /** Absolute path of its SKILL.md. */
  file: string;
}

export interface LineInSession {
  sessionId: string;
  date: string;
  state: LineState;
  /** For Followed (step happened) or Broken: the command, tool call or written line that proves it. */
  proof?: string;
  evidenceId?: string;
  turn?: number;
  /** For Broken: the file the line was written to. */
  file?: string;
  /** For Skipped, and for a "never written" line that held: how many edits Claude made after the load. */
  editsAfterLoad?: number;
}

export interface ObservedLine {
  lineId: string;
  n: number;
  text: string;
  kind: AnatomyEntry["kind"];
  check: "step-happened" | "never-written";
  /** What the check looks for, in the line's own words. For "never written": the banned texts. */
  target: string;
  /** True when "if", "when", "unless", "for" or "only" comes before the target: never Skipped. */
  conditional: boolean;
  counts: Record<LineState, number>;
  sessions: LineInSession[];
}

export interface NotJudged {
  sessionId: string;
  date: string;
  reason: "skill changed since" | "loaded after a compaction";
}

export interface ObserveResult {
  skillId: string;
  skillHash: string;
  /** Frozen test pack: loaded, or not checked with a reason. */
  testPack?: { hash: string } | { notChecked: string };
  /** Sessions of this repo where the skill was loaded. */
  loadedIn: number;
  /** Of those, the ones the findings count. This is the sample size. */
  judged: number;
  notJudged: NotJudged[];
  /** Sessions left out because several scanned skills share the name and the copy they loaded is unknown. */
  copyUnknown?: number;
  lines: ObservedLine[];
  /** Instruction lines no check kind fits. */
  onlySaysIt: { lineId: string; n: number; text: string }[];
  instructionLines: number;
}

/** A line with one of these words before its command is conditional. Fixed list. */
const CONDITION = /\b(?:if|when|unless|for|only)\b/i;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Splits a shell line into simple commands, each a list of words. */
function simpleCommands(command: string): string[][] {
  return command
    .split(/&&|\|\||[;|\n]/)
    .map((part) => part.trim().split(/\s+/).map((w) => w.replace(/^["']|["']$/g, "")).filter(Boolean))
    .filter((words) => words.length);
}

/**
 * Does this Bash command run the named command? Every word of the name must appear, in order, inside
 * one simple command. A word also matches with a version after it: `shadcn` matches `shadcn@latest`.
 */
export function commandMatches(named: string, command: string): boolean {
  const want = named.trim().replace(/^\$\s+/, "").split(/\s+/).filter(Boolean);
  if (!want.length) return false;
  // A word with a blank in it ("briefs/[name].md", "<id>") matches any word of that shape.
  const fits = want.map((w) => (/\[[^\]]+\]|<[^>]+>|\{[^}]+\}/.test(w) ? new RegExp(`^${w.split(/(\[[^\]]+\]|<[^>]+>|\{[^}]+\})/).map((p, k) => (k % 2 ? "[^\\s/]+" : escapeRe(p))).join("")}$`) : null));
  return simpleCommands(command).some((words) => {
    let i = 0;
    for (const w of words) {
      if (w === want[i] || w.startsWith(want[i] + "@") || fits[i]?.test(w)) i += 1;
      if (i === want.length) return true;
    }
    return false;
  });
}

/** Does this Bash command name the script, as a whole path? `scripts/a.py` matches `python .claude/skills/x/scripts/a.py`. */
export function scriptMatches(script: string, command: string): boolean {
  return new RegExp(`(?:^|[\\s"'=/])${escapeRe(script.replace(/^\.\//, ""))}(?=$|[\\s"';|&)])`).test(command);
}

/** Words that make a sentence a "never" sentence. Fixed list. */
// "Without" is left out: "without `await`" and "Without `width` it falls back" name what is missing, not a text to ban.
const NEVER = /\b(?:never|no|not|don't|do not|avoid)\b/i;
/** After one of these words the sentence says what to do instead: texts named there are not banned. */
const INSTEAD = /\b(?:instead|but|use|prefer|rather)\b/i;

/** True when these words run on without a clause break, and are few: the gap between a "never" word and what it bans. */
export function sameClause(between: string): boolean {
  return !/[,;:()]|\s[-–—]\s/.test(between) && between.trim().split(/\s+/).filter(Boolean).length <= 10;
}

/**
 * The only words that may stand between a "never" word and the text it bans. Fixed list.
 * "Never use `X`" and "never a literal `•`" ban a text. "Never ship while `recalc.py` reports errors"
 * and "never share one `shadow` object" name a thing, and ban no text.
 */
const WRITING_WORDS = new Set([
  "use", "using", "write", "writing", "say", "saying", "insert", "add", "include", "output", "put", "type", "show", "print", "emit",
  "a", "an", "the", "any", "literal", "raw", "bare", "word", "words", "phrase", "phrases", "label", "labels", "text", "string", "like", "such", "as", "with", "in",
]);

const SAYS = new Set(["reads", "says", "shows", "contains", "includes", "uses", "is", "named", "called", "labelled", "labeled"]);

/** The gap between a "never" word and the text: only writing words, and none at all after "no", "not" or "without". */
function bansWhatFollows(never: string, between: string): boolean {
  const words = between.toLowerCase().split(/\s+/).filter(Boolean);
  // "Never use raw colors such as X": a short name for the class, then its examples.
  const like = words.join(" ").match(/^(.*?)\s*\b(?:such as|like)$/);
  if (like && like[1].split(/\s+/).filter(Boolean).length <= 4) return true;
  // "No button reads X": a short subject, then a word for what it says.
  if (/^no$/i.test(never) && words.length > 1 && words.length <= 4 && SAYS.has(words[words.length - 1])) return true;
  if (/^(?:no|not|without)$/i.test(never)) return words.length === 0;
  return words.every((w) => WRITING_WORDS.has(w));
}

/** What may join two banned texts in one list: a comma, a slash, "or", "and", "nor". */
const JOINER = /^\s*(?:[,/]|,?\s*(?:or|and|nor))?\s*$/i;

const QUOTED = /"[^"\n]{1,80}"|“[^”\n]{1,80}”|`[^`\n]{1,80}`/g;

export interface Banned {
  text: string;
  /** "copy": text in quotes, matched as a whole string or a whole piece of visible text. "code": text in backticks, matched as a whole token. */
  as: "copy" | "code";
}

/**
 * The texts a line says never to write, filled from the line's own words. A text counts when it is
 * in quotes or backticks, in a sentence with a "never" word, after that word and before any "use … instead".
 */
export function bannedTexts(lineText: string): Banned[] {
  const out: Banned[] = [];
  // A sentence ends at . ! or ?, but not after "e.g.", "i.e.", "etc." or "vs.".
  for (const sentence of lineText.split(/(?<!\b(?:e\.g|i\.e|etc|vs|cf)\.)(?<=[.!?])\s+(?=[A-Z"“(`])/)) {
    // The "never" word must be the sentence's own: one inside a quoted text does not count.
    const neg = sentence.replace(QUOTED, (q) => " ".repeat(q.length)).match(NEVER);
    if (!neg || neg.index === undefined) continue;
    let rest = sentence.slice(neg.index + neg[0].length);
    // "Never use X" names what is banned: an "instead" word right after the "never" word is skipped.
    const lead = rest.match(/^\s*(?:use|prefer)\b/i);
    const from = lead ? lead[0].length : 0;
    const stop = rest.slice(from).match(INSTEAD);
    if (stop && stop.index !== undefined) rest = rest.slice(0, from + stop.index);
    const marked = [...rest.matchAll(/"([^"\n]{1,80})"|“([^”\n]{1,80})”|`([^`\n]{1,80})`/g)];
    // The first text must sit in the same clause as the "never" word: "if no target file), … `x`" bans nothing.
    if (marked.length && !sameClause(rest.slice(0, marked[0].index))) continue;
    // And the words in between must be about writing: the line then bans a text, not a thing the text names.
    if (marked.length && !bansWhatFollows(neg[0], rest.slice(from, marked[0].index).replace(/^\s*(?:use|prefer)\b/i, ""))) continue;
    // never "correct" its kind: a quoted word used as the sentence's own verb is not a text to ban.
    if (marked.length && !rest.slice(0, marked[0].index).trim()) {
      const after = rest.slice((marked[0].index ?? 0) + marked[0][0].length);
      if (/^\s+(?!(?:or|and|nor)\b)[A-Za-z]/.test(after)) continue;
    }
    let end = -1;
    for (const m of marked) {
      // The list of banned texts ends at the first text that is not joined to the one before it.
      if (end >= 0 && !JOINER.test(rest.slice(end, m.index))) break;
      end = (m.index ?? 0) + m[0].length;
      const text = (m[1] ?? m[2] ?? m[3]).trim();
      // One plain character, such as a dot, is in nearly every output: no test can tell a break from normal text.
      if (text.length > 1 || /[^\x00-\x7f]/.test(text)) out.push({ text, as: m[3] !== undefined ? "code" : "copy" });
    }
  }
  return out.filter((b, i) => out.findIndex((x) => x.text === b.text) === i);
}

/** A reply this long is an output, not a remark. Fixed. */
export const OUTPUT_REPLY_CHARS = 200;

/** The first line of a reply that holds the banned text, or null. A text in quotes is matched as a whole phrase, in its own letter case. */
export function saidLineWith(banned: Banned, reply: string): string | null {
  const t = escapeRe(banned.text);
  const re = new RegExp(banned.as === "code" ? `(?<![\\w-])${t}(?![\\w-])` : `(?<![\\p{L}\\p{N}])${t}(?![\\p{L}\\p{N}])`, "u");
  return reply.split(/\r?\n/).find((l) => re.test(l)) ?? null;
}

/** The first line of `added` that holds the banned text, or null. */
export function writtenLineWith(banned: Banned, added: string): string | null {
  const t = escapeRe(banned.text);
  const re = banned.as === "code" ? new RegExp(`(?<![\\w-])${t}(?![\\w-])`) : new RegExp(`(?:["'\`>]\\s*)${t}(?:\\s*["'\`<])`);
  return added.split(/\r?\n/).find((l) => re.test(l)) ?? null;
}

export interface Target {
  kind: "script" | "command" | "tool";
  name: string;
}

/** A bare tool name names no specific step. Those lines are "only says it", not step-happened. */
export const BARE_STEP_TOOLS = new Set(["Bash", "Edit", "Write"]);

export function targetsOf(line: AnatomyEntry): Target[] {
  return [
    ...line.scripts.map((name) => ({ kind: "script" as const, name })),
    ...line.commands.map((name) => ({ kind: "command" as const, name })),
    ...line.tools.filter((name) => !BARE_STEP_TOOLS.has(name)).map((name) => ({ kind: "tool" as const, name })),
  ];
}

export function isConditional(line: AnatomyEntry, target: Target): boolean {
  const at = line.text.indexOf(target.name);
  return CONDITION.test(at === -1 ? line.text : line.text.slice(0, at));
}

/** The three things Claude can do that a step check looks at. */
export type Probe = { type: "command"; command: string } | { type: "write"; file: string } | { type: "tool"; name: string };

/** The proof that this one action is the step the line names, or null. */
export function targetHit(target: Target, e: Probe): string | null {
  if (target.kind === "script") return e.type === "command" && scriptMatches(target.name, e.command) ? e.command : null;
  if (target.kind === "command") return e.type === "command" && commandMatches(target.name, e.command) ? e.command : null;
  // A tool named by its short name also matches its full MCP name: get_component is mcp__server__get_component.
  return e.type === "tool" && (e.name === target.name || e.name.endsWith(`__${target.name}`)) ? `tool call: ${e.name}` : null;
}

function hit(target: Target, e: SessionEvent): string | null {
  if (e.type !== "command" && e.type !== "write" && e.type !== "tool") return null;
  if (e.failed) return null;
  return targetHit(target, e);
}

/** When the SKILL.md last changed: its last commit when it is in git and unchanged since, else the file time. */
export function skillChangedAt(file: string): Date {
  try {
    const dir = path.dirname(file);
    const opts = { cwd: dir, encoding: "utf8" as const, stdio: ["ignore", "pipe", "ignore"] as ["ignore", "pipe", "ignore"] };
    const dirty = execFileSync("git", ["status", "--porcelain", "--", path.basename(file)], opts).trim();
    if (!dirty) {
      const iso = execFileSync("git", ["log", "-1", "--format=%cI", "--", path.basename(file)], opts).trim();
      if (iso) return new Date(iso);
    }
  } catch {
    /* Not in git: the file time is what there is. */
  }
  return fs.statSync(file).mtime;
}

/** One line's verdict in one run: what the judge and Observe both use. */
export interface RunLineVerdict {
  state: LineState;
  /** The command, tool call or written line that proves it, trimmed for display. */
  proof?: string;
  /** For a broken ban: the proving line as found, the file (or "Claude's reply") it was in. */
  rawProof?: string;
  file?: string;
  /** The event that proves it. */
  at?: SessionEvent;
  /** For skipped, and a ban that held: edits Claude made in the run. */
  editsAfterLoad?: number;
}

/**
 * A step line in one run: followed when one of its targets ran; skipped when Claude edited files and the step
 * never ran and nothing makes it conditional; else it did not come up.
 */
export function judgeStep(targets: Target[], conditional: boolean, events: SessionEvent[]): RunLineVerdict {
  const edits = events.filter((e) => e.type === "write").length;
  for (const e of events) {
    const proof = targets.map((x) => hit(x, e)).find(Boolean);
    if (proof) return { state: "followed", proof, at: e };
  }
  if (edits > 0 && !conditional) return { state: "skipped", editsAfterLoad: edits };
  return { state: "did-not-come-up" };
}

/**
 * A ban line in one run: broken when Claude added a banned text to a file, or said it in a reply; followed when
 * Claude edited a file or wrote a reply long enough to be an output and never did; else it did not come up.
 */
export function judgeBan(banned: Banned[], events: SessionEvent[], cwd: string): RunLineVerdict {
  const writes = events.filter((e) => e.type === "write");
  const replies = events.filter((e) => e.type === "reply");
  for (const e of writes) {
    if (e.type !== "write") continue;
    for (const b of banned) {
      const proof = writtenLineWith(b, e.added);
      // Broken counts only what Claude added: not when the text was already in what the edit replaced.
      if (!proof || (e.replaced !== undefined && writtenLineWith(b, e.replaced))) continue;
      const rel = path.relative(cwd, e.file);
      return { state: "broken", proof: proof.trim(), rawProof: proof, file: rel.startsWith("..") ? e.file : rel, at: e };
    }
  }
  // For a writing skill the output is the reply itself: a banned text there breaks the line too.
  for (const e of replies) {
    if (e.type !== "reply") continue;
    for (const b of banned) {
      const proof = saidLineWith(b, e.text);
      if (proof) return { state: "broken", proof: proof.trim(), rawProof: proof, file: "Claude's reply", at: e };
    }
  }
  const wrote = writes.length > 0 || replies.some((e) => e.type === "reply" && e.text.length >= OUTPUT_REPLY_CHARS);
  return wrote ? { state: "followed", editsAfterLoad: writes.length } : { state: "did-not-come-up" };
}

export interface ObserveOptions {
  /** The repo whose sessions are read. */
  root?: string;
  /** Where the session logs are. Default: Claude Code's own folder. */
  sessionsDir?: string;
  /** Already-read sessions, to read the logs once for many skills. */
  sessions?: SessionRead[];
  /** When the SKILL.md last changed. Default: read from git or the file. */
  changedAt?: Date;
  /** Save the proving lines to the evidence store. Default true. */
  save?: boolean;
  /**
   * The scanned skills that share this skill's name. A session counts only when the copy it loaded is this one.
   * A bare number of 2 or more, with no files to tell the copies apart, counts nothing.
   */
  copies?: number | Copy[];
}

type Load = Extract<SessionEvent, { type: "skill-loaded" }>;
const loadsOf = (s: SessionRead, skill: ObservedSkill) =>
  s.events.filter((e): e is Load => e.type === "skill-loaded" && (e.name === skill.name || e.name.slice(e.name.lastIndexOf(":") + 1) === skill.name));

export function observeSkill(skill: ObservedSkill, opts: ObserveOptions = {}): ObserveResult {
  const root = opts.root ?? repoRoot();
  const anatomy: AnatomyRecord = anatomyOfFile(skill.id, skill.file);
  const packLoad = loadTestPack(skill.id, anatomy.skillHash, root);
  const testPack = packLoad.ok ? { hash: packLoad.pack.hash } : { notChecked: packLoad.reason };
  // Only a proven test judges a line. The tests come from the frozen pack; a pack that is only missing or out
  // of date is made again from the SKILL.md, with the same proof. A pack changed by hand judges nothing.
  const tests: LineTest[] = packLoad.ok ? packLoad.pack.tests : packLoad.remake ? makeTests(anatomy).tests : [];
  const provenOf = (lineId: string, kinds: LineTest["kind"][]) => tests.filter((t) => t.lineId === lineId && kinds.includes(t.kind) && t.proof.state === "proven");
  // A banned text is looked for only when a proven test catches it: a never-written test that names it, or a
  // text-pattern test that fails on it.
  const provenBan = (lineId: string, text: string) =>
    provenOf(lineId, ["never-written"]).some((t) => t.targets.some((x) => x.name === text)) ||
    provenOf(lineId, ["text-pattern"]).some((t) => !runOnOutput(t, [{ key: "ban", text }]).pass);
  const sessions = opts.sessions ?? readSessions({ root, dir: opts.sessionsDir });
  const changedAt = opts.changedAt ?? skillChangedAt(skill.file);
  const copies = Array.isArray(opts.copies) && opts.copies.length > 1 ? opts.copies : null;
  // With several copies of one name, a session of another copy is not a session of this skill.
  const mine = (s: SessionRead) => (copies ? copyOf(loadsOf(s, skill)[0], copies) : null);
  const isOther = (s: SessionRead) => {
    const c = mine(s);
    return !!c && typeof c !== "string" && path.resolve(c.file) !== path.resolve(skill.file);
  };
  const loaded = sessions.filter((s) => loadsOf(s, skill).length && !isOther(s));
  let copyUnknown = 0;
  const notJudged: NotJudged[] = [];
  const windows: { session: SessionRead; events: SessionEvent[] }[] = [];

  for (const s of loaded) {
    const load = loadsOf(s, skill)[0];
    const date = s.startedAt.slice(0, 10);
    if (mine(s) === "which-copy-unknown") {
      copyUnknown += 1;
      continue;
    }
    if (s.startedAt && new Date(s.startedAt) < changedAt) {
      notJudged.push({ sessionId: s.id, date, reason: "skill changed since" });
      continue;
    }
    if (load.afterCompaction) {
      notJudged.push({ sessionId: s.id, date, reason: "loaded after a compaction" });
      continue;
    }
    // What Claude did after the load, in the same log, up to the first compaction.
    const events = s.events.filter((e) => e.agent === load.agent && e.line > load.line && !e.afterCompaction);
    windows.push({ session: s, events });
  }

  if (typeof opts.copies === "number" && opts.copies > 1) copyUnknown = loaded.length;
  const judgedSessions = typeof opts.copies === "number" && opts.copies > 1 ? [] : windows;
  const lines: ObservedLine[] = [];
  const onlySaysIt: ObserveResult["onlySaysIt"] = [];
  const evidence: { input: NewEvidence; at: LineInSession }[] = [];

  for (const line of anatomy.lines) {
    if (line.kind === "unsorted" || line.kind === "when") continue;
    // A line can name more than one way to do its step ("call `check_layout` or run `kit check`"): any of them counts.
    const targets = provenOf(line.id, ["step-happened"]).length ? targetsOf(line) : [];
    const target = targets[0];
    const banned = target ? [] : bannedTexts(line.text).filter((b) => provenBan(line.id, b.text));
    if (!target && banned.length) {
      const counts: Record<LineState, number> = { followed: 0, broken: 0, skipped: 0, "did-not-come-up": 0 };
      const per: LineInSession[] = [];
      for (const { session, events } of judgedSessions) {
        const date = session.startedAt.slice(0, 10);
        const v = judgeBan(banned, events, session.cwd);
        const row: LineInSession = v.state === "broken" ? { sessionId: session.id, date, state: "broken", proof: v.proof, file: v.file, turn: v.at!.turn } : v.state === "followed" ? { sessionId: session.id, date, state: "followed", editsAfterLoad: v.editsAfterLoad } : { sessionId: session.id, date, state: "did-not-come-up" };
        if (v.state === "broken") {
          const e = v.at!;
          evidence.push({
            at: row,
            input: {
              skillId: skill.id, lineId: line.id, lineHash: line.hash, kind: "written-line", proof: v.rawProof!, file: v.file!,
              session: { id: session.id, date: session.startedAt, turn: e.turn, logLine: e.line, ...(e.agent ? { agent: e.agent } : {}) },
            },
          });
        }
        counts[row.state] += 1;
        per.push(row);
      }
      lines.push({ lineId: line.id, n: line.n, text: line.text.split("\n")[0], kind: line.kind, check: "never-written", target: banned.map((b) => b.text).join(", "), conditional: false, counts, sessions: per });
      continue;
    }
    if (!target) {
      onlySaysIt.push({ lineId: line.id, n: line.n, text: line.text.split("\n")[0] });
      continue;
    }
    const conditional = isConditional(line, target);
    const counts: Record<LineState, number> = { followed: 0, broken: 0, skipped: 0, "did-not-come-up": 0 };
    const per: LineInSession[] = [];
    for (const { session, events } of judgedSessions) {
      const date = session.startedAt.slice(0, 10);
      const v = judgeStep(targets, conditional, events);
      const row: LineInSession = v.state === "followed" ? { sessionId: session.id, date, state: "followed", proof: v.proof, turn: v.at!.turn } : v.state === "skipped" ? { sessionId: session.id, date, state: "skipped", editsAfterLoad: v.editsAfterLoad } : { sessionId: session.id, date, state: "did-not-come-up" };
      if (v.state === "followed") {
        const e = v.at!;
        evidence.push({
          at: row,
          input: {
            skillId: skill.id, lineId: line.id, lineHash: line.hash, kind: "command", proof: v.proof!,
            session: { id: session.id, date: session.startedAt, turn: e.turn, logLine: e.line, ...(e.agent ? { agent: e.agent } : {}) },
          },
        });
      }
      counts[row.state] += 1;
      per.push(row);
    }
    lines.push({ lineId: line.id, n: line.n, text: line.text.split("\n")[0], kind: line.kind, check: "step-happened", target: targets.map((x) => x.name).join(" or "), conditional, counts, sessions: per });
  }

  if (opts.save !== false && evidence.length) {
    const saved = saveEvidence(evidence.map((x) => x.input), root);
    saved.forEach((item, i) => (evidence[i].at.evidenceId = item.id));
  }

  return {
    skillId: skill.id,
    skillHash: anatomy.skillHash,
    testPack,
    loadedIn: loaded.length,
    judged: judgedSessions.length,
    ...(copyUnknown ? { copyUnknown } : {}),
    notJudged,
    lines,
    onlySaysIt,
    instructionLines: anatomy.instructionLines,
  };
}

export interface LoadedOverview {
  name: string;
  sessions: number;
  loads: number;
  byClaude: number;
  byPerson: number;
  /** "known": one scanned skill has this name. */
  match: "known" | "not-scanned" | "which-copy-unknown";
}

/** Every skill loaded in this repo's sessions, most loaded first. */
export function loadedOverview(sessions: SessionRead[], scanned: (string | Copy)[]): LoadedOverview[] {
  const by = new Map<string, LoadedOverview & { seen: Set<string> }>();
  for (const s of sessions) {
    for (const e of s.events) {
      if (e.type !== "skill-loaded") continue;
      const c = copyOf(e, scanned);
      const match = typeof c === "string" ? c : "known";
      const cur = by.get(e.name) ?? { name: e.name, sessions: 0, loads: 0, byClaude: 0, byPerson: 0, match, seen: new Set<string>() };
      // One load whose copy is unknown marks the whole row.
      if (match === "which-copy-unknown") cur.match = match;
      cur.loads += 1;
      if (e.by === "claude") cur.byClaude += 1;
      else cur.byPerson += 1;
      cur.seen.add(s.id);
      by.set(e.name, cur);
    }
  }
  return [...by.values()]
    .map(({ seen, ...rest }) => ({ ...rest, sessions: seen.size }))
    .sort((a, b) => b.loads - a.loads || (a.name < b.name ? -1 : 1));
}
