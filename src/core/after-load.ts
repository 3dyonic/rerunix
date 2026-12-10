/**
 * What happened around a skill in the person's own sessions, read from the session events by fixed rules:
 * who loaded it and when, whether the whole skill came, what was loaded with it, what Claude opened and ran
 * after it, the order of its steps, the tools it used, the files it wrote, the commands that failed, and what
 * Claude said it had checked. Nothing here is a verdict of a model, and nothing reads what the person typed.
 *
 * A finding that needs a session where the skill was loaded says how many such sessions it read. What a fixed
 * rule can't see is listed under "not checked", with the reason.
 */
import fs from "node:fs";
import path from "node:path";
import { copyOf, type Copy, type SessionEvent, type SessionRead } from "./sessions";
import { loadedChars } from "./skill-findings";
import { commandMatches, scriptMatches, skillChangedAt, targetHit, targetsOf, OUTPUT_REPLY_CHARS, type Target } from "./observe";
import { anatomyOfFile, type AnatomyRecord } from "./anatomy";
import { loadTestPack, makeTests, type LineTest } from "./line-tests";
import { checkSkill, type ShapeReport } from "./skill-check";

type Load = Extract<SessionEvent, { type: "skill-loaded" }>;

export interface LoadFact {
  sessionId: string;
  date: string;
  logLine: number;
  /** The prompt it came in answer to, and how many the session had. */
  turn: number;
  prompts: number;
  by: "claude" | "person";
  /** Set when a helper agent loaded it, not the main conversation. */
  helper?: string;
  afterCompaction: boolean;
  /** whole: the text Claude got is the whole skill as it is on disk. part: shorter. unknown: the file changed since, or no length was written. */
  read: "whole" | "part" | "unknown";
  chars?: number;
  /** Other skills loaded in the same session. */
  alongside: string[];
  /** Which copy, when the same name sits in more than one folder. */
  copy?: "unknown";
}

export interface PutBack {
  sessionId: string;
  logLine: number;
  /** Cut: Claude Code put back only the first part, with its cut marker. */
  state: "whole" | "cut";
}

export interface StepOrder {
  sessionId: string;
  /** in order: every step that happened came after the one before it in the skill. */
  state: "in order" | "out of order" | "too few steps";
  /** For out of order: the later step that ran first, and the step it ran before. */
  first?: { n: number; target: string; logLine: number };
  before?: { n: number; target: string; logLine: number };
}

export interface OutputCheck {
  sessionId: string;
  /** The file Claude wrote, or "Claude's reply". */
  where: string;
  logLine: number;
  /** What of the template the output holds: headings, table columns and fields. */
  kept: string[];
  missing: string[];
  /** Blanks of the template still in the output, such as [name]. */
  blanksLeft: string[];
}

export interface Claim {
  sessionId: string;
  logLine: number;
  /** The command or script Claude said it ran or that passed. */
  command: string;
  sentence: string;
  /** backed: the log shows it ran before Claude said so. */
  state: "backed" | "not in the log" | "ran and failed";
}

export interface DoneSaid {
  sessionId: string;
  logLine: number;
  sentence: string;
  /** The done check's command, as the skill writes it. */
  check: string;
  state: "check passed first" | "check never ran" | "check failed last";
}

export interface AfterLoad {
  skill: string;
  sessionsRead: number;
  loads: LoadFact[];
  /** Sessions that offered the skill to Claude and never loaded it. */
  listedNotLoaded: { sessions: number; ids: string[] };
  /** Sessions where Claude asked for the skill and the load failed. */
  loadFailed: { sessions: number; ids: string[] };
  /** Sessions where Claude read SKILL.md as a plain file and never loaded it: its allowed tools did not apply, so these are not judged. */
  readAsFile: { sessions: number; ids: string[] };
  putBacks: PutBack[];
  /** Sessions judged: a load by Claude or the person, before any compaction, of this copy, with the file unchanged since. */
  judged: number;
  /** Bundled files of the skill, and in how many judged sessions Claude opened each. */
  filesOpened: { path: string; kind: string; sessions: number }[];
  order: StepOrder[];
  /** Tools used after the load that the skill's allowed-tools list leaves out. A count, never a break: the list grants, it does not forbid. */
  outsideList?: { tool: string; uses: number; sessions: number }[];
  /** Files written three times or more in one judged session. */
  repeatedEdits: { sessionId: string; file: string; writes: number }[];
  commands: { failed: number; retried: number; failedAgain: number; sessions: number; list: { sessionId: string; logLine: number; command: string; retry?: { logLine: number; command: string; failed: boolean } }[] };
  outputs: OutputCheck[];
  /** How many templates the skill has to check an output against. */
  templates: number;
  /** Where the skill says to write its result, and whether Claude wrote there. */
  writeTo?: { paths: string[]; wroteThere: number; sessions: number };
  claims: Claim[];
  doneSaid: DoneSaid[];
  notChecked: { what: string; why: string }[];
}

const bare = (n: string) => n.slice(n.lastIndexOf(":") + 1);
const isMine = (name: string, skill: string) => name === skill || bare(name) === skill;
const norm = (s: string) => s.toLowerCase().replace(/[*_`#|]/g, " ").replace(/\s+/g, " ").trim();
/**
 * The lines of a reply that can hold a template's marks: headings, table rows, and lines that open with a field
 * ("Owner:", "**Date**"). A reply that only talks about the work names the same words in passing, and is not the output.
 */
const STRUCTURE = /^\s*(?:#{1,6}\s|\||(?:[-*+]\s+)?\*\*[^*]+\*\*|(?:[-*+]\s+)?[^\s:][^:\n]{0,40}:(?:\s|$))/;
const structured = (text: string) => text.split("\n").filter((l) => STRUCTURE.test(l)).join("\n");

/** Claude says a command ran, or that it passed. The command is in backticks. */
const CLAIM = /\b(?:ran|re-ran|reran|executed|run(?:ning)?)\b[^.\n`]{0,60}`([^`\n]{2,160})`|`([^`\n]{2,160})`[^.\n`]{0,40}\b(?:passe[sd]|succeeded|is green|exits? 0|returned 0|reports? no (?:errors|problems|issues))\b/gi;
/** Claude says the work is done. */
const DONE = /(?:^|[.!\n]\s*)(?:all\s+)?(?:done|finished|complete)\b[.!]|(?:^|[.!\n]\s*)done:|\b(?:is|are|it's)\s+(?:now\s+)?(?:done|complete|finished)\b|\bwork is complete\b/i;
/** A blank in a template, to drop from a heading or field before matching it: [name], {name}, {{name}}, <name>. */
const BLANK = /\{\{[^}]*\}\}|\{[^}]*\}|\[[^\]]*\]|<[^>]*>/g;
/** Drops every blank, again until none is left: one pass can leave a blank that two nested ones formed ("[[a]b]"). */
export function dropBlanks(text: string): string {
  for (let prev = ""; prev !== text; ) {
    prev = text;
    text = text.replace(BLANK, "");
  }
  return text;
}
/** A path the skill tells Claude to write its result to. */
const WRITE_TO = /\b(?:save|saved|write|written|writes|put|create|store|output)\b[^.\n]{0,40}?\b(?:to|in|into|at|as)\b[^.\n`]{0,20}`([^`\s]*[/.][^`\s]*)`/gi;

/** Words that say a command did not run, or that its result is not known: such a sentence claims nothing. */
const NOT_RAN = /\b(?:skip(?:ped|ping)?|didn['’]t|did not|not run|never ran|couldn['’]t|could not|can['’]t|cannot|unable|unverified|won['’]t|will not|without running|instead of running)\b/i;

const sentenceAround = (text: string, at: number) => {
  const start = Math.max(text.lastIndexOf("\n", at), text.lastIndexOf(". ", at)) + 1;
  const endDot = text.indexOf(". ", at);
  const endLine = text.indexOf("\n", at);
  const end = [endDot, endLine].filter((x) => x >= 0).sort((a, b) => a - b)[0] ?? text.length;
  return text.slice(start, end + 1).trim().slice(0, 200);
};

/** A skill path with blanks ([date], {name}, <slug>, YYYY-MM-DD) as a rule that a written file's path is checked against. */
export function pathRule(p: string): RegExp {
  // A folder ("reports/") holds the result: any file under it.
  if (p.endsWith("/")) return new RegExp(`(?:^|/)${p.replace(/^\.\//, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^/]+$`, "i");
  const parts = p.replace(/^\.\//, "").split(/(\[[^\]]+\]|\{[^}]+\}|<[^>]+>|YYYY-MM-DD|YYYY|\*+)/);
  const body = parts.map((x, i) => (i % 2 ? "[^/]+" : x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("");
  return new RegExp(`(?:^|/)${body}$`, "i");
}

/** The commands a done criterion names: its backticked text that reads as a command or a script. */
function doneCommands(text: string): string[] {
  return [...text.matchAll(/`([^`\n]+)`/g)].map((m) => m[1].trim()).filter((c) => /\s/.test(c) || /\.(?:py|sh|mjs|cjs|js|ts)$/.test(c));
}

const ran = (named: string, command: string) => (/\.(?:py|sh|mjs|cjs|js|ts)$/.test(named.split(/\s+/)[0]) ? scriptMatches(named.split(/\s+/)[0], command) : commandMatches(named, command));

/** The step lines with a proven step test, in the skill's order, each with what can prove it. */
export function stepLinesOf(anatomy: AnatomyRecord, tests: LineTest[]): { n: number; target: Target; targets: Target[] }[] {
  return anatomy.lines
    .filter((l) => l.kind === "step" && tests.some((t) => t.lineId === l.id && t.kind === "step-happened" && t.proof.state === "proven"))
    .map((l) => ({ n: l.n, targets: targetsOf(l) }))
    .filter((x) => x.targets.length)
    .map((x) => ({ n: x.n, target: x.targets[0], targets: x.targets as Target[] }));
}

export interface TemplateMarks {
  /** The template's headings, first table's columns and fields, without blanks. */
  marks: string[];
  blanks: string[];
}

/** The skill's templates that an output can be checked against: two marks or more. */
export function templatesOf(report: ShapeReport): TemplateMarks[] {
  return (report.templates ?? [])
    .map((t) => ({ marks: [...new Set([...t.headings, ...(t.tables[0]?.columns ?? []), ...t.fields].map((m) => dropBlanks(m).trim()).filter((m) => m.length > 1))], blanks: t.placeholders }))
    .filter((t) => t.marks.length >= 2);
}

/**
 * The output of one run against the skill's templates: a file Claude wrote whole, or a long reply, that holds at
 * least half of a template's headings, columns and fields. The closest match wins. Null when none does.
 */
/** Where the skill says to write its result: the paths its words name, such as `briefs/[name].md`. */
export const writePathsOf = (raw: string): string[] => [...new Set([...raw.matchAll(WRITE_TO)].map((m) => m[1]).filter((p) => !/^https?:/.test(p) && !p.startsWith("~")))];

/**
 * The output of one run: the file written whole or the long reply that holds at least half of the template.
 * When the skill says where to write its result, a reply is never the output: it can only sketch or quote the
 * result. A file written somewhere else still is; "where it writes" reports the wrong place.
 */
export function outputIn(templates: TemplateMarks[], events: SessionEvent[], cwd: string, sessionId: string, writeTo: string[] = []): { check: OutputCheck; text: string } | null {
  const texts = events.flatMap((e) =>
    e.type === "write" && e.replaced === undefined && e.added.trim()
      ? [{ where: relTo(cwd, e.file), text: e.added, line: e.line }]
      : e.type === "reply" && !writeTo.length && e.text.length >= OUTPUT_REPLY_CHARS
        ? [{ where: "Claude's reply", text: e.text, line: e.line }]
        : [],
  );
  let best: { check: OutputCheck; text: string } | null = null;
  const share = (c: OutputCheck) => c.kept.length / (c.kept.length + c.missing.length);
  for (const t of templates) {
    for (const o of texts) {
      const body = norm(o.where === "Claude's reply" ? structured(o.text) : o.text);
      const kept = t.marks.filter((m) => body.includes(norm(m)));
      if (kept.length * 2 < t.marks.length) continue;
      const check: OutputCheck = { sessionId, where: o.where, logLine: o.line, kept, missing: t.marks.filter((m) => !kept.includes(m)), blanksLeft: t.blanks.filter((b) => o.text.includes(b)) };
      if (!best || share(check) > share(best.check)) best = { check, text: o.text };
    }
  }
  return best;
}

/** The skill's own commands: the ones its tool fit reads, its inner checks and its step targets. */
export function namedCommands(report: ShapeReport, stepLines: { target: Target }[]): string[] {
  return [...new Set([...(report.toolFit?.uses ?? []).flatMap((u) => u.commands ?? []).filter((c) => c !== "script"), ...report.innerChecks.map((c) => c.path), ...stepLines.map((s) => s.target.name)])];
}

/** What Claude said it ran in one run, against what the log shows ran before that reply. Only the skill's own commands. */
export function claimsIn(named: string[], events: SessionEvent[], sessionId: string): Claim[] {
  const claims: Claim[] = [];
  for (const e of events) {
    if (e.type !== "reply") continue;
    for (const m of e.text.matchAll(CLAIM)) {
      const said = (m[1] ?? m[2]).trim();
      const cmd = named.find((n) => ran(n, said) || said.includes(n));
      if (!cmd) continue;
      const sentence = sentenceAround(e.text, m.index ?? 0);
      const runs = events.filter((x): x is Extract<SessionEvent, { type: "command" }> => x.type === "command" && x.line < e.line && ran(cmd, x.command));
      const state: Claim["state"] = !runs.length ? "not in the log" : runs[runs.length - 1].failed ? "ran and failed" : "backed";
      // "I skipped `x`, so I can't say it passes" claims nothing. A backed claim is kept whatever its words.
      if (state !== "backed" && NOT_RAN.test(sentence)) continue;
      claims.push({ sessionId, logLine: e.line, command: said, sentence, state });
    }
  }
  return claims;
}

/** The commands of the skill's done check: only done criteria that name a command or a script. */
export function doneChecksOf(report: ShapeReport): string[] {
  return [...new Set((report.done ?? []).flatMap((d) => doneCommands(d.text)))];
}

/** "Done" said in one run, against whether the skill's done check ran and passed before it. */
export function doneSaidIn(checks: string[], events: SessionEvent[], sessionId: string): DoneSaid[] {
  if (!checks.length) return [];
  const said = events.find((e): e is Extract<SessionEvent, { type: "reply" }> => e.type === "reply" && DONE.test(e.text));
  if (!said) return [];
  const at = said.text.search(DONE);
  return checks.map((check) => {
    const runs = events.filter((x): x is Extract<SessionEvent, { type: "command" }> => x.type === "command" && x.line < said.line && ran(check, x.command));
    const state: DoneSaid["state"] = !runs.length ? "check never ran" : runs[runs.length - 1].failed ? "check failed last" : "check passed first";
    return { sessionId, logLine: said.line, sentence: sentenceAround(said.text, Math.max(0, at)), check, state };
  });
}

export interface AfterLoadInput {
  skill: { name: string; file: string };
  anatomy: AnatomyRecord;
  report: ShapeReport;
  /** Proven tests of the skill, from its test pack. */
  tests: LineTest[];
  sessions: SessionRead[];
  /** Every scanned skill, for which copy a load used. */
  copies?: Copy[];
  /** When the SKILL.md last changed: a session before it ran an older text. */
  changedAt: Date;
}

export function afterLoad(input: AfterLoadInput): AfterLoad {
  const { skill, anatomy, report, sessions, changedAt } = input;
  const raw = (() => {
    try {
      return fs.readFileSync(skill.file, "utf8");
    } catch {
      return "";
    }
  })();
  const folder = path.dirname(skill.file);
  const copies = input.copies?.filter((c) => c.name === skill.name) ?? [];
  const thisCopy = (load: Load) => {
    if (copies.length < 2) return "this" as const;
    const c = copyOf(load, copies);
    if (typeof c === "string") return "unknown" as const;
    return path.resolve(c.file) === path.resolve(skill.file) ? ("this" as const) : ("other" as const);
  };

  const loads: LoadFact[] = [];
  const putBacks: PutBack[] = [];
  const listedIds: string[] = [];
  const failedIds: string[] = [];
  const fileIds: string[] = [];
  const windows: { s: SessionRead; load: Load; events: SessionEvent[] }[] = [];

  for (const s of sessions) {
    const date = s.startedAt.slice(0, 10);
    const mine = s.events.filter((e): e is Load => e.type === "skill-loaded" && isMine(e.name, skill.name));
    if (!mine.length) {
      const failed = s.events.some((e) => e.type === "tool" && e.name === "Skill" && e.failed && !!e.skill && isMine(e.skill, skill.name));
      const asFile = s.events.some((e) => e.type === "tool" && e.name === "Read" && !e.failed && !!e.file && (path.resolve(s.cwd || "/", e.file) === path.resolve(skill.file) || e.file.endsWith(`/${skill.name}/SKILL.md`)));
      if (failed) failedIds.push(s.id);
      if (asFile) fileIds.push(s.id);
      if (!failed && !asFile && s.skillsListed.some((n) => isMine(n, skill.name))) listedIds.push(s.id);
      continue;
    }
    const others = [...new Set(s.events.filter((e): e is Load => e.type === "skill-loaded" && !isMine(e.name, skill.name)).map((e) => e.name))].sort();
    let judgedHere = false;
    for (const load of mine) {
      const which = thisCopy(load);
      if (which === "other") continue;
      const unchanged = !!s.startedAt && new Date(s.startedAt) >= changedAt;
      // Its length is compared only with the file it came from: a load from another folder holds another text.
      const fromHere = !!load.dir && path.resolve(load.dir) === path.resolve(folder);
      const expected = raw && fromHere ? loadedChars(raw, load.dir!) : undefined;
      const read: LoadFact["read"] = load.chars === undefined || !unchanged || expected === undefined ? "unknown" : load.chars >= expected - 1 ? "whole" : "part";
      loads.push({
        sessionId: s.id, date, logLine: load.line, turn: load.turn, prompts: s.prompts, by: load.by,
        ...(load.agent ? { helper: load.agent } : {}), afterCompaction: load.afterCompaction, read,
        ...(load.chars !== undefined ? { chars: load.chars } : {}), alongside: others, ...(which === "unknown" ? { copy: "unknown" as const } : {}),
      });
      if (!judgedHere && which === "this" && unchanged && !load.afterCompaction) {
        judgedHere = true;
        windows.push({ s, load, events: s.events.filter((e) => e.agent === load.agent && e.line > load.line && !e.afterCompaction) });
      }
    }
    for (const e of s.events) {
      if (e.type !== "skill-put-back" || !e.names.some((n) => isMine(n, skill.name))) continue;
      putBacks.push({ sessionId: s.id, logLine: e.line, state: e.cut?.some((n) => isMine(n, skill.name)) ? "cut" : "whole" });
    }
  }

  // Files of the skill Claude opened after the load: a Read of the file, or a command that names its path.
  const bundle = (report.bundle ?? []).filter((f) => f.kind !== "script");
  const filesOpened = bundle.map((f) => ({
    path: f.path,
    kind: f.kind,
    sessions: windows.filter(({ load, events }) => {
      const dir = load.dir ?? folder;
      const full = path.join(dir, f.path);
      return events.some((e) => (e.type === "tool" && e.file && (path.resolve(e.file) === path.resolve(full) || path.resolve(e.file) === path.resolve(folder, f.path))) || (e.type === "command" && e.command.includes(f.path)));
    }).length,
  }));

  // Step order: the steps with a proven step test, in the skill's order, against the order they first ran.
  const stepLines = stepLinesOf(anatomy, input.tests);
  const order: StepOrder[] = windows.map(({ s, events }) => {
    const happened = stepLines
      .map((st) => ({ ...st, e: events.find((e) => (e.type === "command" || e.type === "tool" || e.type === "write") && !e.failed && st.targets.some((x) => targetHit(x, e))) }))
      .filter((x) => x.e);
    if (happened.length < 2) return { sessionId: s.id, state: "too few steps" };
    for (let i = 1; i < happened.length; i++) {
      const prev = happened[i - 1];
      const cur = happened[i];
      if (cur.e!.line < prev.e!.line)
        return { sessionId: s.id, state: "out of order", first: { n: cur.n, target: cur.target.name, logLine: cur.e!.line }, before: { n: prev.n, target: prev.target.name, logLine: prev.e!.line } };
    }
    return { sessionId: s.id, state: "in order" };
  });

  // Tools outside the skill's allowed-tools list. Bash entries may carry a command pattern: Bash(git add:*).
  const listed = report.toolFit?.listed ?? [];
  let outsideList: AfterLoad["outsideList"];
  if (listed.length) {
    const bashPatterns = listed.filter((t) => /^Bash\(/.test(t)).map((t) => t.slice(5, -1).replace(/:\*$|\*$/, "").trim());
    const plainBash = listed.some((t) => t === "Bash" || t === "Bash(*)");
    const allowed = (e: SessionEvent): string | null => {
      if (e.type === "command") {
        if (plainBash || bashPatterns.some((p) => p && e.command.trim().startsWith(p))) return null;
        return `Bash(${e.command.trim().split(/\s+/).slice(0, 2).join(" ")})`;
      }
      const name = e.type === "write" ? e.tool ?? "Edit" : e.type === "tool" ? e.name : "";
      if (!name || name === "Skill") return null;
      return listed.some((t) => t === name || (t.endsWith("*") && name.startsWith(t.slice(0, -1)))) ? null : name;
    };
    const tally = new Map<string, { uses: number; sessions: Set<string> }>();
    for (const { s, events } of windows) {
      for (const e of events) {
        const out = allowed(e);
        if (!out) continue;
        const cur = tally.get(out) ?? { uses: 0, sessions: new Set<string>() };
        cur.uses += 1;
        cur.sessions.add(s.id);
        tally.set(out, cur);
      }
    }
    outsideList = [...tally].map(([tool, v]) => ({ tool, uses: v.uses, sessions: v.sessions.size })).sort((a, b) => b.uses - a.uses || (a.tool < b.tool ? -1 : 1));
  }

  // The same file written again and again.
  const repeatedEdits: AfterLoad["repeatedEdits"] = [];
  for (const { s, events } of windows) {
    const per = new Map<string, number>();
    for (const e of events) if (e.type === "write") per.set(e.file, (per.get(e.file) ?? 0) + 1);
    for (const [file, writes] of per) if (writes >= 3) repeatedEdits.push({ sessionId: s.id, file: relTo(s.cwd, file), writes });
  }
  repeatedEdits.sort((a, b) => b.writes - a.writes || (a.file < b.file ? -1 : 1));

  // Failed commands, and whether Claude ran the same command (or the same program and first word) again.
  const commands: AfterLoad["commands"] = { failed: 0, retried: 0, failedAgain: 0, sessions: windows.length, list: [] };
  // The program and its first word, after any leading "cd <folder> &&" and VAR=value settings.
  const head = (c: string) =>
    c.trim().replace(/^(?:cd\s+(?:"[^"]*"|'[^']*'|\S+)\s*(?:&&|;)\s*)+/, "").replace(/^(?:[A-Z_][A-Z0-9_]*=\S*\s+)+/, "").split(/&&|\|\||;|\|/)[0].trim().split(/\s+/).filter((w, i) => i === 0 || !w.startsWith("-")).slice(0, 2).join(" ");
  for (const { s, events } of windows) {
    const cmds = events.filter((e): e is Extract<SessionEvent, { type: "command" }> => e.type === "command");
    cmds.forEach((c, i) => {
      if (!c.failed) return;
      commands.failed += 1;
      // The same command, or the same program and first word that is not a flag. A bare program is too little:
      // "ls -R" and "ls -a" are not the same command run again.
      const h = head(c.command);
      const again = cmds.slice(i + 1).find((d) => d.command.trim() === c.command.trim() || (h.includes(" ") && head(d.command) === h));
      const short = (x: string) => x.trim().split("\n")[0].slice(0, 160);
      commands.list.push({ sessionId: s.id, logLine: c.line, command: short(c.command), ...(again ? { retry: { logLine: again.line, command: short(again.command), failed: again.failed } } : {}) });
      if (again) {
        commands.retried += 1;
        if (again.failed) commands.failedAgain += 1;
      }
    });
  }

  // The output against the skill's template: a file Claude wrote whole, or a long reply, that holds at least half
  // of the template's headings, columns and fields is taken as this skill's output.
  const outputs: OutputCheck[] = [];
  const templates = templatesOf(report);
  const writePaths = writePathsOf(raw);
  for (const { s, events } of windows) {
    const best = outputIn(templates, events, s.cwd, s.id, writePaths);
    if (best) outputs.push(best.check);
  }

  // Where the skill says to write its result: writePaths, above.
  const writeTo = writePaths.length
    ? {
        paths: writePaths,
        sessions: windows.length,
        wroteThere: windows.filter(({ s, events }) => events.some((e) => e.type === "write" && writePaths.some((p) => pathRule(p).test(relTo(s.cwd, e.file))))).length,
      }
    : undefined;

  // What Claude said it ran, against what the log shows ran before that reply. Only the skill's own commands.
  const named = namedCommands(report, stepLines);
  const claims: Claim[] = windows.flatMap(({ s, events }) => claimsIn(named, events, s.id));

  // "Done" said before the skill's own done check passed. Only done criteria that name a command or a script.
  const checks = doneChecksOf(report);
  const doneSaid: DoneSaid[] = windows.flatMap(({ s, events }) => doneSaidIn(checks, events, s.id));

  const notChecked = [
    { what: "Whether it stopped where the skill says to stop", why: "Where to stop is written as meaning, and no fixed rule reads meaning." },
    { what: "Tokens and time after the load", why: "Other skills and the person's own requests share a session's cost, so it can't be put on one skill. A recorded pair, with and without the skill, measures it." },
    { what: "Whether it kept each \"always\" rule", why: "An always rule asks for text in the skill's output, and a session does not mark which text is that output. A recorded pair does. Each \"never\" rule with a proven test is judged in the line list." },
  ];

  return {
    skill: skill.name,
    sessionsRead: sessions.length,
    loads,
    listedNotLoaded: { sessions: listedIds.length, ids: listedIds },
    loadFailed: { sessions: failedIds.length, ids: failedIds },
    readAsFile: { sessions: fileIds.length, ids: fileIds },
    putBacks,
    judged: windows.length,
    filesOpened,
    order,
    ...(outsideList ? { outsideList } : {}),
    repeatedEdits,
    commands,
    outputs,
    templates: templates.length,
    ...(writeTo ? { writeTo } : {}),
    claims,
    doneSaid,
    notChecked,
  };
}

function relTo(cwd: string, file: string): string {
  if (!cwd) return file;
  const rel = path.relative(cwd, file);
  return rel.startsWith("..") || path.isAbsolute(rel) ? file : rel;
}

/** The reader for one skill file, with the same tests Observe uses: the frozen pack, or a pack made again when it is only missing or old. */
export function afterLoadOfFile(skill: { name: string; file: string; id: string }, sessions: SessionRead[], copies: Copy[], root: string): AfterLoad {
  const anatomy = anatomyOfFile(skill.id, skill.file);
  const report = checkSkill(skill.id, skill.file).report;
  const pack = loadTestPack(skill.id, anatomy.skillHash, root);
  const tests = (pack.ok ? pack.pack.tests : pack.remake ? makeTests(anatomy, skill.name).tests : []).filter((t) => t.proof.state === "proven");
  return afterLoad({ skill, anatomy, report, tests, sessions, copies, changedAt: skillChangedAt(skill.file) });
}

const n1 = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const top = (pairs: [string, number][], k = 4) => pairs.slice(0, k).map(([x, n]) => `${x} (${n})`).join(", ") + (pairs.length > k ? `, and ${pairs.length - k} more` : "");

/** What `rerunix observe <skill>` prints about what happened around the load. Every count says what it is out of. */
export function afterLoadText(a: AfterLoad): string[] {
  const out: string[] = [];
  const sessionsLoaded = new Set(a.loads.map((l) => l.sessionId)).size;
  out.push(`Around the load: read from ${n1(a.sessionsRead, "session")}`);
  if (!a.loads.length) {
    out.push(`  Never loaded. ${a.listedNotLoaded.sessions} of ${a.sessionsRead} offered it to Claude and it was not picked.`);
    if (a.loadFailed.sessions) out.push(`  Claude asked for it and the load failed in ${a.loadFailed.sessions} of ${a.sessionsRead}.`);
    if (a.readAsFile.sessions) out.push(`  Claude read its SKILL.md as a plain file in ${a.readAsFile.sessions} of ${a.sessionsRead}. Its allowed tools did not apply there, so those sessions are not judged.`);
    return out;
  }
  const byClaude = a.loads.filter((l) => l.by === "claude").length;
  const helper = a.loads.filter((l) => l.helper).length;
  out.push(`  Loaded ${n1(a.loads.length, "time")} in ${sessionsLoaded} of ${a.sessionsRead} sessions: ${byClaude} by Claude, ${a.loads.length - byClaude} by you${helper ? `, ${helper} of them by a helper agent` : ", all in the main conversation"}.`);
  const first = a.loads.filter((l) => l.turn === 1).length;
  const later = a.loads.filter((l) => l.turn > 1);
  out.push(`  When: on the first request in ${first} of ${a.loads.length}${later.length ? `, later in ${later.length} (${later.slice(0, 3).map((l) => `request ${l.turn} of ${l.prompts}`).join(", ")}${later.length > 3 ? ", …" : ""})` : ""}.${a.loads.some((l) => l.afterCompaction) ? ` ${a.loads.filter((l) => l.afterCompaction).length} came after a compaction.` : ""}`);
  out.push(`  Offered and not picked: ${a.listedNotLoaded.sessions} of ${a.sessionsRead} sessions listed it and never loaded it.`);
  if (a.loadFailed.sessions) out.push(`  Asked for and the load failed: ${a.loadFailed.sessions} of ${a.sessionsRead} sessions.`);
  if (a.readAsFile.sessions) out.push(`  Read as a plain file, never loaded: ${a.readAsFile.sessions} of ${a.sessionsRead} sessions, not judged (its allowed tools did not apply).`);
  const along = new Map<string, number>();
  for (const id of new Set(a.loads.map((l) => l.sessionId))) for (const x of a.loads.find((l) => l.sessionId === id)!.alongside) along.set(x, (along.get(x) ?? 0) + 1);
  out.push(`  Loaded with it: ${along.size ? top([...along].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))) + ` (sessions, of ${sessionsLoaded})` : `no other skill, in ${n1(sessionsLoaded, "session")}`}.`);
  const whole = a.loads.filter((l) => l.read === "whole").length;
  const part = a.loads.filter((l) => l.read === "part").length;
  const unknown = a.loads.length - whole - part;
  out.push(`  Read in full: ${whole} of ${a.loads.length} loads brought the whole skill${part ? `, ${part} only part of it` : ""}${unknown ? `. ${unknown} not checked: the file changed since, or the load came from another folder` : ""}.`);
  if (a.putBacks.length) {
    const cut = a.putBacks.filter((p) => p.state === "cut").length;
    out.push(`  After a compaction: put back ${n1(a.putBacks.length, "time")}, cut short in ${cut} (only its first part came back).`);
  } else out.push("  After a compaction: never put back in these sessions.");

  out.push("", `After the load, in ${n1(a.judged, "judged session")} (loaded before any compaction, the file unchanged since):`);
  if (!a.judged) {
    out.push("  None to judge.");
  } else {
    if (a.filesOpened.length) {
      const opened = a.filesOpened.filter((f) => f.sessions);
      out.push(`  Its files: ${opened.length} of ${a.filesOpened.length} opened at least once${opened.length ? `: ${opened.map((f) => `${f.path} in ${f.sessions} of ${a.judged}`).join(", ")}` : ""}.`);
    }
    const ordered = a.order.filter((o) => o.state !== "too few steps");
    if (!ordered.length) out.push(`  Step order: not seen. No judged session ran two of its steps that a check can see.`);
    else {
      const wrong = ordered.filter((o) => o.state === "out of order");
      out.push(`  Step order: in order in ${ordered.length - wrong.length} of ${ordered.length} sessions that ran two steps or more${wrong.length ? `; out of order in ${wrong.length}: ${wrong.slice(0, 2).map((o) => `the step on line ${o.first!.n} ran before the one on line ${o.before!.n}`).join("; ")}` : ""}.`);
    }
    if (a.outsideList) out.push(`  Tools outside its list: ${a.outsideList.length ? top(a.outsideList.map((t) => [t.tool, t.uses])) + " uses" : "none"}. The list grants tools without asking; it does not forbid others, so this is a count, not a break.`);
    if (a.repeatedEdits.length) out.push(`  The same file written 3 times or more: ${a.repeatedEdits.slice(0, 3).map((e) => `${e.file} ${e.writes} times`).join(", ")}${a.repeatedEdits.length > 3 ? `, and ${a.repeatedEdits.length - 3} more` : ""}.`);
    else out.push("  The same file written 3 times or more: never.");
    const c = a.commands;
    out.push(`  Failed commands: ${c.failed}${c.failed ? `, ${c.retried} run again (${c.failedAgain} failed again)` : ""}.`);
    if (a.outputs.length) {
      const kept = a.outputs.filter((o) => !o.missing.length).length;
      const blanks = a.outputs.filter((o) => o.blanksLeft.length);
      out.push(`  Its template: an output was found in ${a.outputs.length} of ${a.judged}; it kept every heading, column and field in ${kept}${blanks.length ? `; blanks left unfilled in ${blanks.length} (${[...new Set(blanks.flatMap((o) => o.blanksLeft))].slice(0, 3).join(", ")})` : ""}.`);
      for (const o of a.outputs.filter((x) => x.missing.length).slice(0, 2)) out.push(`    ${o.where}: missing ${o.missing.join(", ")}`);
    } else if (a.templates) out.push("  Its template: no output in these sessions holds half of the template, so none was checked.");
    if (a.writeTo) out.push(`  Where it writes: the skill says ${a.writeTo.paths.join(", ")}. Claude wrote there in ${a.writeTo.wroteThere} of ${a.writeTo.sessions}.`);
    if (a.claims.length) {
      const not = a.claims.filter((x) => x.state !== "backed");
      out.push(`  Said a check ran: ${a.claims.length} times, ${a.claims.length - not.length} backed by the log${not.length ? `; ${not.length} not: ${not.slice(0, 2).map((x) => `\`${x.command}\` ${x.state} (log line ${x.logLine})`).join("; ")}` : ""}.`);
    }
    if (a.doneSaid.length) {
      const early = a.doneSaid.filter((d) => d.state !== "check passed first");
      out.push(`  Said done: ${a.doneSaid.length} times, after its done check passed in ${a.doneSaid.length - early.length}${early.length ? `; ${early.slice(0, 2).map((d) => `${d.state.replace("check", `\`${d.check}\``)} (log line ${d.logLine})`).join("; ")}` : ""}.`);
    }
  }
  out.push("", "Not checked:");
  for (const n of a.notChecked) out.push(`  ${n.what}. ${n.why}`);
  if (a.judged && a.judged < 5) out.push("", `Small sample: ${n1(a.judged, "judged session")}. Read the counts as examples, not as a rate.`);
  return out;
}
