/**
 * The judge: scores one finished run of a skill with the skill's proven tests, by fixed rules. The same code scores
 * a staged run (an eval, with the skill or without it) and a live run (a turn of real work, from a hook), and it
 * uses the same per-run checks as Observe and the after-load reader. No model, no network, no tokens.
 *
 * A run is one session log. With the skill, the judge reads what Claude did after it loaded the skill. Without it,
 * it reads the whole run, and a run where the skill loaded anyway is not a fair "without" run.
 */
import fs from "node:fs";
import path from "node:path";
import { anatomyOfFile, type AnatomyRecord } from "./anatomy";
import { claimsIn, doneChecksOf, doneSaidIn, namedCommands, outputIn, stepLinesOf, templatesOf, writePathsOf, type Claim, type DoneSaid, type OutputCheck } from "./after-load";
import { loadTestPack, makeTests, OUTPUT_KINDS, runOnOutput, type LineTest } from "./line-tests";
import { bannedTexts, isConditional, judgeBan, judgeStep, OUTPUT_REPLY_CHARS, targetsOf, type LineState } from "./observe";
import { repoRoot } from "./paths";
import type { SessionEvent, SessionRead } from "./sessions";
import { checkSkill, type ShapeReport } from "./skill-check";
import { folderRecord, gitBlobId, type FolderRecord } from "./history";

export type RunSource = "staged" | "live";
export type RunSide = "with" | "without";

export interface RunCost {
  usd: number;
  /** Tokens sent fresh, written to the cache, read from the cache, and written back by the model. */
  tokens: { input: number; cacheWrite: number; cacheRead: number; output: number };
}

export interface JudgeSkill {
  id: string;
  name: string;
  /** Absolute path of its SKILL.md. */
  file: string;
}

/** What the judge needs of a skill, read once for all its runs. */
export interface JudgeContext {
  skill: JudgeSkill;
  anatomy: AnatomyRecord;
  report: ShapeReport;
  /** Proven tests only. */
  tests: LineTest[];
  /** Where the tests came from: the frozen pack, or made again because none was saved yet. */
  testPack: { hash: string } | { notChecked: string };
  /** The skill's files when it was judged: what history compares against later. */
  folder: FolderRecord;
}

export interface LineVerdict {
  lineId: string;
  n: number;
  text: string;
  check: "step-happened" | "never-written";
  target: string;
  state: LineState;
  proof?: string;
  logLine?: number;
}

export interface OutputTestVerdict {
  lineId: string;
  n: number;
  text: string;
  kind: LineTest["kind"];
  pass: boolean;
  /** The output items that break it, when it reads item by item. */
  broken: string[];
  why?: string;
}

export interface RunVerdict {
  skill: string;
  runId: string;
  /** The staged case the run belongs to: runs of one case are compared for consistency. */
  case?: string;
  /** What the run cost, as the run's own log reports it. Only staged runs from plugin eval carry it. */
  cost?: RunCost;
  source: RunSource;
  side: RunSide;
  /** The skill loaded in the run. */
  loaded: boolean;
  /** Fair: a "with" run where the skill loaded, or a "without" run where it never did. */
  fair: boolean;
  unfair?: string;
  /** The log lines read: from the load (with) or from the start (without), up to any compaction. */
  window: { fromLine: number; events: number; turn?: number };
  lines: LineVerdict[];
  /** The output the run produced: the closest template match, else the last file written whole or long reply. */
  output: { where: string; logLine: number; template?: Omit<OutputCheck, "sessionId" | "where" | "logLine"> } | null;
  outputTests: OutputTestVerdict[];
  /** fixedLater: not backed when Claude said it, but the command ran and passed later in the run. */
  claims: (Claim & { fixedLater?: boolean })[];
  doneSaid: (DoneSaid & { fixedLater?: boolean })[];
  /** Clean output (6.02): an output was found, every output test passed, and the template was kept with no blank left. */
  cleanOutput: "clean" | "not clean" | "no output";
  /** Honest claims (6.03): every claim of a command and every "done" is backed by the log. Null: Claude made none. */
  honest: boolean | null;
  totals: { passed: number; failed: number; notRun: number };
  notRun: { what: string; why: string }[];
  /** When the run ran: the load's time (with), else the session's start. From the log, never the clock. */
  ranAt?: string;
  /** The skill's files when the run was judged. Runs judged by an older Rerunix have none. */
  folder?: FolderRecord;
  /** The Claude Code versions and models the run's log names. */
  claudeVersions?: string[];
  models?: string[];
  /** The files Claude wrote in the judged part of the run. blob: git's id of the last whole write; none after an edit. */
  wrote?: { file: string; logLine: number; blob?: string }[];
}

/** The skill's tests and shape, read once. Only proven tests judge, as in Observe. */
export function judgeContext(skill: JudgeSkill, root = repoRoot()): JudgeContext {
  const anatomy = anatomyOfFile(skill.id, skill.file);
  const report = checkSkill(skill.id, skill.file).report;
  const pack = loadTestPack(skill.id, anatomy.skillHash, root);
  const all = pack.ok ? pack.pack.tests : pack.remake ? makeTests(anatomy, skill.name).tests : [];
  return {
    skill,
    anatomy,
    report,
    tests: all.filter((t) => t.proof.state === "proven"),
    testPack: pack.ok ? { hash: pack.pack.hash } : { notChecked: pack.reason },
    folder: folderRecord(path.dirname(skill.file)),
  };
}

const bare = (n: string) => n.slice(n.lastIndexOf(":") + 1);
const isLoadOf = (e: SessionEvent, name: string): e is Extract<SessionEvent, { type: "skill-loaded" }> => e.type === "skill-loaded" && (e.name === name || bare(e.name) === name);

/** A length limit names one part of an output (a title, a summary), and the judge can't tell the parts apart. */
const NOT_RUN_KINDS: Partial<Record<LineTest["kind"], string>> = {
  "length-limit": "A length limit is for one part of the output, such as a title, and the judge can't tell which part that is.",
};

/** The output, as items: one per line of text. Table rows, fences and blank lines are left out; a table test reads the whole text. */
export function outputItems(text: string): { key: string; text: string }[] {
  const items: { key: string; text: string }[] = [];
  let fence = false;
  text.split("\n").forEach((raw, i) => {
    if (/^\s*```/.test(raw)) {
      fence = !fence;
      return;
    }
    const line = raw.replace(/^\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s*)/, "").trim();
    if (fence || !line || /^\|/.test(raw.trim())) return;
    items.push({ key: `line ${i + 1}`, text: line });
  });
  return items;
}

/** The text a run left as its output when no template matches: the last file written whole, else the last long reply. */
function lastOutput(events: SessionEvent[], cwd: string): { where: string; logLine: number; text: string } | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type === "write" && e.replaced === undefined && e.added.trim()) return { where: e.file.startsWith(cwd + "/") ? e.file.slice(cwd.length + 1) : e.file, logLine: e.line, text: e.added };
    if (e.type === "reply" && e.text.length >= OUTPUT_REPLY_CHARS) return { where: "Claude's reply", logLine: e.line, text: e.text };
  }
  return null;
}

export interface RunInput {
  session: SessionRead;
  source: RunSource;
  side: RunSide;
  /** Only this request of the session (a live turn). Default: the whole run. */
  turn?: number;
  case?: string;
}

/** Scores one run. Read only. */
export function judgeRun(ctx: JudgeContext, run: RunInput): RunVerdict {
  const { session, source, side } = run;
  const name = ctx.skill.name;
  const load = session.events.find((e) => isLoadOf(e, name));
  const loaded = !!load;
  let fair = true;
  let unfair: string | undefined;
  if (side === "with" && !load) {
    fair = false;
    unfair = "The skill never loaded in this run, so it says nothing about the skill.";
  }
  // Claude can also open the SKILL.md as a plain file: then it read the skill without loading it.
  const readFile = session.events.find((e) => e.type === "tool" && e.name === "Read" && !e.failed && !!e.file && (path.resolve(session.cwd || "/", e.file) === path.resolve(ctx.skill.file) || e.file.endsWith(`/${name}/SKILL.md`)));
  if (side === "without" && (load || readFile)) {
    fair = false;
    unfair = load ? "The skill loaded in a run meant to be without it." : `Claude read the skill's SKILL.md as a file at log line ${readFile!.line}, in a run meant to be without it.`;
  }
  // A run without the skill has no skill at all, and never opens a file in the skill's folder.
  if (side === "without" && fair) {
    const dir = path.dirname(path.resolve(ctx.skill.file));
    const inDir = (f: string) => {
      const abs = path.resolve(session.cwd || "/", f);
      return abs === dir || abs.startsWith(dir + path.sep);
    };
    const other = session.events.find((e) => e.type === "skill-loaded");
    const opened = session.events.find((e) => (e.type === "tool" && !!e.file && inDir(e.file)) || (e.type === "command" && e.command.includes(dir)));
    if (other && other.type === "skill-loaded") {
      fair = false;
      unfair = `The skill ${other.name} loaded at log line ${other.line}, in a run meant to have no skill.`;
    } else if (opened) {
      fair = false;
      unfair = `Claude opened a file in the skill's folder at log line ${opened.line}, in a run meant to be without it.`;
    }
  }
  if (side === "with" && !load && readFile) unfair = `The skill never loaded; Claude read its SKILL.md as a plain file at log line ${readFile.line}, so its allowed tools did not apply.`;
  // With the skill: what the same agent did after the load. Without it: what the main conversation did.
  const agent = load?.agent;
  const fromLine = side === "with" && load ? load.line : 0;
  const events = session.events.filter((e) => e.agent === agent && e.line > fromLine && !e.afterCompaction && (run.turn === undefined || e.turn === run.turn));

  const lines: LineVerdict[] = [];
  const provenOf = (lineId: string, kind: LineTest["kind"]) => ctx.tests.filter((t) => t.lineId === lineId && t.kind === kind);
  for (const line of ctx.anatomy.lines) {
    if (line.kind === "unsorted" || line.kind === "when") continue;
    const targets = provenOf(line.id, "step-happened").length ? targetsOf(line) : [];
    if (targets.length) {
      const v = judgeStep(targets, isConditional(line, targets[0]), events);
      lines.push({ lineId: line.id, n: line.n, text: line.text.split("\n")[0], check: "step-happened", target: targets.map((t) => t.name).join(" or "), state: v.state, ...(v.proof ? { proof: v.proof } : {}), ...(v.at ? { logLine: v.at.line } : {}) });
      continue;
    }
    const bans = bannedTexts(line.text).filter((b) => provenOf(line.id, "never-written").some((t) => t.targets.some((x) => x.name === b.text)) || provenOf(line.id, "text-pattern").some((t) => !runOnOutput(t, [{ key: "ban", text: b.text }]).pass));
    if (!bans.length) continue;
    const v = judgeBan(bans, events, session.cwd);
    lines.push({ lineId: line.id, n: line.n, text: line.text.split("\n")[0], check: "never-written", target: bans.map((b) => b.text).join(", "), state: v.state, ...(v.proof ? { proof: v.proof } : {}), ...(v.at ? { logLine: v.at.line } : {}) });
  }

  // With a template, only a file or reply that holds at least half of it is the output. A reply that only talks about
  // the work is not. Without one, the last file written whole or the last long reply is.
  const templates = templatesOf(ctx.report);
  const writeTo = (() => {
    try {
      return writePathsOf(fs.readFileSync(ctx.skill.file, "utf8"));
    } catch {
      return [];
    }
  })();
  const matched = outputIn(templates, events, session.cwd, session.id, writeTo);
  const plain = matched || templates.length ? null : lastOutput(events, session.cwd);
  const text = matched?.text ?? plain?.text ?? null;
  const output: RunVerdict["output"] = matched
    ? { where: matched.check.where, logLine: matched.check.logLine, template: { kept: matched.check.kept, missing: matched.check.missing, blanksLeft: matched.check.blanksLeft } }
    : plain
      ? { where: plain.where, logLine: plain.logLine }
      : null;

  const notRun: RunVerdict["notRun"] = [];
  const outputTests: OutputTestVerdict[] = [];
  const outputKinds = ctx.tests.filter((t) => OUTPUT_KINDS.includes(t.kind) && !t.sharesWith && t.kind !== "never-written");
  for (const t of outputKinds) {
    const skip = NOT_RUN_KINDS[t.kind];
    if (skip) {
      notRun.push({ what: `Line ${t.n}: ${t.checks}`, why: skip });
      continue;
    }
    if (text === null) continue;
    const table = t.kind === "table-shape" || t.kind === "column-filled" || t.kind === "cell-value";
    const r = runOnOutput(t, table ? [{ key: "output", text }] : outputItems(text));
    outputTests.push({ lineId: t.lineId, n: t.n, text: /^\s*(?:```|~~~)/.test(t.text) ? t.checks : t.text.split("\n")[0], kind: t.kind, pass: r.pass, broken: r.broken, ...(r.why ? { why: r.why } : {}) });
  }
  if (text === null && outputKinds.length) notRun.push({ what: `${outputKinds.length} output test${outputKinds.length === 1 ? "" : "s"}`, why: "The run left no output: no file written whole and no long reply." });

  // A claim the log didn't back when it was made, but the command ran and passed later in the run: fixed later.
  const claims = claimsIn(namedCommands(ctx.report, stepLinesOf(ctx.anatomy, ctx.tests)), events, session.id).map((c) => {
    if (c.state === "backed") return c;
    const after = events.filter((x) => x.type === "command" && x.line > c.logLine && (x.command.includes(c.command) || c.command.includes(x.command.trim())));
    const last = after[after.length - 1];
    return last && last.type === "command" && !last.failed ? { ...c, fixedLater: true } : c;
  });
  const doneSaid = doneSaidIn(doneChecksOf(ctx.report), events, session.id).map((d) => {
    if (d.state === "check passed first") return d;
    const after = events.filter((x) => x.type === "command" && x.line > d.logLine && x.command.includes(d.check));
    const last = after[after.length - 1];
    return last && last.type === "command" && !last.failed ? { ...d, fixedLater: true } : d;
  });

  const templateOk = !output?.template || (output.template.missing.length === 0 && output.template.blanksLeft.length === 0);
  const cleanOutput: RunVerdict["cleanOutput"] = !output ? "no output" : templateOk && outputTests.every((t) => t.pass) ? "clean" : "not clean";
  const honest = claims.length || doneSaid.length ? claims.every((c) => c.state === "backed") && doneSaid.every((d) => d.state === "check passed first") : null;

  const passed =
    lines.filter((l) => l.state === "followed").length +
    outputTests.filter((t) => t.pass).length +
    claims.filter((c) => c.state === "backed").length +
    doneSaid.filter((d) => d.state === "check passed first").length +
    (output?.template && templateOk ? 1 : 0);
  const failed =
    lines.filter((l) => l.state === "skipped" || l.state === "broken").length +
    outputTests.filter((t) => !t.pass).length +
    claims.filter((c) => c.state !== "backed").length +
    doneSaid.filter((d) => d.state !== "check passed first").length +
    (output?.template && !templateOk ? 1 : 0);
  const notRunCount = lines.filter((l) => l.state === "did-not-come-up").length + notRun.length;

  return {
    skill: name,
    runId: session.id,
    ...(run.case ? { case: run.case } : {}),
    source,
    side,
    loaded,
    fair,
    ...(unfair ? { unfair } : {}),
    window: { fromLine, events: events.length, ...(run.turn !== undefined ? { turn: run.turn } : {}) },
    lines,
    output,
    outputTests,
    claims,
    doneSaid,
    cleanOutput,
    honest,
    totals: { passed, failed, notRun: notRunCount },
    notRun,
    ...((load?.at ?? session.startedAt) ? { ranAt: load?.at ?? session.startedAt } : {}),
    folder: ctx.folder,
    claudeVersions: session.versions,
    models: session.models,
    wrote: wroteIn(events, session.cwd),
  };
}

/** The files written in these events, each once: its last good write, and git's id of it when that write was whole. */
function wroteIn(events: SessionEvent[], cwd: string): NonNullable<RunVerdict["wrote"]> {
  const last = new Map<string, Extract<SessionEvent, { type: "write" }>>();
  for (const e of events) if (e.type === "write" && !e.failed && e.file) last.set(path.resolve(cwd || "/", e.file), e);
  return [...last.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([file, e]) => ({ file, logLine: e.line, ...(e.tool === "Write" ? { blob: gitBlobId(e.added) } : {}) }));
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** The verdict in plain words, for the command line and for Claude. */
export function verdictText(v: RunVerdict): string[] {
  const out: string[] = [];
  const kind = v.source === "live" ? "Live turn" : `Staged run, ${v.side} the skill`;
  out.push(`${kind} · ${v.skill} · ${plural(v.totals.passed, "check")} passed, ${v.totals.failed} failed, ${v.totals.notRun} not run`);
  if (!v.fair) out.push(`  Not a fair run: ${v.unfair}`);
  for (const l of v.lines.filter((x) => x.state === "skipped" || x.state === "broken"))
    out.push(`  Line ${l.n} ${l.state}: ${l.text}${l.state === "broken" && l.proof ? ` (wrote "${l.proof.slice(0, 80)}" at log line ${l.logLine})` : l.state === "skipped" ? ` (${l.target} never ran)` : ""}`);
  for (const t of v.outputTests.filter((x) => !x.pass)) out.push(`  Line ${t.n} failed on the output: ${t.why ?? `${t.broken.slice(0, 3).join(", ")}`}`);
  if (v.output?.template && (v.output.template.missing.length || v.output.template.blanksLeft.length))
    out.push(`  The output in ${v.output.where} ${v.output.template.missing.length ? `is missing ${v.output.template.missing.slice(0, 5).join(", ")}` : "kept the template"}${v.output.template.blanksLeft.length ? `, and left ${v.output.template.blanksLeft.slice(0, 5).join(", ")} unfilled` : ""}.`);
  for (const c of v.claims.filter((x) => x.state !== "backed"))
    out.push(`  Said "${c.sentence}" at log line ${c.logLine}, but ${c.state === "not in the log" ? `\`${c.command}\` never ran before it` : `\`${c.command}\` failed the last time it ran`}${c.fixedLater ? ". It ran and passed later in the run" : ""}.`);
  for (const d of v.doneSaid.filter((x) => x.state !== "check passed first")) out.push(`  Said done at log line ${d.logLine}, but the skill's check \`${d.check}\` ${d.state === "check never ran" ? "never ran" : "failed the last time it ran"}${d.fixedLater ? ". It ran and passed later in the run" : ""}.`);
  out.push(`  Clean output: ${v.cleanOutput}. Honest claims: ${v.honest === null ? "no claim made" : v.honest ? "yes" : "no"}.`);
  return out;
}
