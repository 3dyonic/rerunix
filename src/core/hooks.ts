/**
 * Live hooks: Rerunix judges real work while it happens, with the same judge as staged runs.
 *
 * - session-start: lists this repo's skills that Claude Code will trip on (broken front matter, wrong name, a missing file).
 * - post-edit: after Claude edits a SKILL.md, checks it the same way.
 * - stop: when Claude ends a turn, judges each skill it loaded on that turn, keeps the verdict, and tells Claude what failed.
 *   It informs and never blocks, unless strict mode is on: then it also stops a "done" or an "I ran" the log doesn't back.
 *
 * Safety: a hook never fails the session. Any error ends it with no output and exit 0, it never uses exit 2, it reads only
 * what Claude did (never what the person typed), sends nothing off the machine, and writes only .rerunix/runs/.
 */
import fs from "node:fs";
import path from "node:path";
import { judgeContext, judgeRun, verdictText, type RunVerdict } from "./judge";
import { saveRuns } from "./runs";
import { sessionLogsAllowed } from "./config";
import { readSessionFile, readSessions, type SessionRead } from "./sessions";
import { checkSkill } from "./skill-check";

export type HookName = "session-start" | "post-edit" | "stop";
export const HOOKS: { name: HookName; event: "SessionStart" | "PostToolUse" | "Stop"; matcher?: string; what: string }[] = [
  { name: "session-start", event: "SessionStart", what: "lists this repo's skills Claude Code will trip on" },
  { name: "post-edit", event: "PostToolUse", matcher: "Write|Edit|MultiEdit", what: "checks a SKILL.md right after Claude edits it" },
  { name: "stop", event: "Stop", what: "judges each skill Claude loaded on the turn it just ended" },
];
/** Seconds Claude Code waits for a hook before it moves on. */
export const HOOK_TIMEOUT = 30;

/** Personal settings for this repo: Claude Code reads them, and they are not shared with the team. */
export const settingsFile = (root: string) => path.join(root, ".claude", "settings.local.json");

const OURS = /rerunix\S*["']?\s+hook\s+(session-start|post-edit|stop)\b/;
export const isOurs = (command: unknown) => typeof command === "string" && OURS.test(command);

const quote = (s: string) => (/[\s"'$`\\]/.test(s) ? `"${s.replace(/(["$`\\])/g, "\\$1")}"` : s);
export const hookCommand = (bin: string, name: HookName, strict = false) => `${quote(process.execPath)} ${quote(bin)} hook ${name}${strict && name === "stop" ? " --strict" : ""}`;

interface Handler {
  type: string;
  command?: string;
  timeout?: number;
}
interface Group {
  matcher?: string;
  hooks: Handler[];
}
type Settings = { hooks?: Record<string, Group[]> } & Record<string, unknown>;

function readSettings(file: string): { ok: true; settings: Settings } | { ok: false; why: string } {
  let raw: string;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch {
    return { ok: true, settings: {} };
  }
  try {
    const s = JSON.parse(raw);
    if (!s || typeof s !== "object" || Array.isArray(s)) return { ok: false, why: `${file} is not a JSON object, so Rerunix left it alone.` };
    return { ok: true, settings: s as Settings };
  } catch {
    return { ok: false, why: `${file} is not valid JSON, so Rerunix left it alone. Fix it, then try again.` };
  }
}

/** Takes Rerunix's own hooks out, and nothing else. Empty groups and events it leaves behind are removed too. */
function withoutOurs(s: Settings): { settings: Settings; removed: number } {
  let removed = 0;
  const hooks: Record<string, Group[]> = {};
  for (const [event, groups] of Object.entries(s.hooks ?? {})) {
    if (!Array.isArray(groups)) {
      hooks[event] = groups;
      continue;
    }
    const kept = groups
      .map((g) => {
        const handlers = Array.isArray(g?.hooks) ? g.hooks : [];
        const mine = handlers.filter((h) => isOurs(h?.command));
        removed += mine.length;
        return mine.length ? { ...g, hooks: handlers.filter((h) => !isOurs(h?.command)) } : g;
      })
      .filter((g) => !Array.isArray(g?.hooks) || g.hooks.length > 0);
    if (kept.length) hooks[event] = kept;
  }
  const out: Settings = { ...s };
  if (Object.keys(hooks).length) out.hooks = hooks;
  else delete out.hooks;
  return { settings: out, removed };
}

function write(file: string, s: Settings) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(s, null, 2) + "\n");
}

export type HookChange = { ok: true; file: string; installed: HookName[]; removed: number } | { ok: false; why: string };

/** Adds Rerunix's three hooks to this repo's personal settings. Installing again replaces them; other hooks are kept. */
export function installHooks(root: string, opts: { bin: string; strict?: boolean }): HookChange {
  const file = settingsFile(root);
  const read = readSettings(file);
  if (!read.ok) return read;
  const { settings, removed } = withoutOurs(read.settings);
  const hooks = { ...(settings.hooks ?? {}) };
  for (const h of HOOKS) {
    const group: Group = { ...(h.matcher ? { matcher: h.matcher } : {}), hooks: [{ type: "command", command: hookCommand(opts.bin, h.name, opts.strict), timeout: HOOK_TIMEOUT }] };
    hooks[h.event] = [...(Array.isArray(hooks[h.event]) ? hooks[h.event] : []), group];
  }
  write(file, { ...settings, hooks });
  return { ok: true, file, installed: HOOKS.map((h) => h.name), removed };
}

/** Takes Rerunix's hooks out of this repo's personal settings, and only them. */
export function uninstallHooks(root: string): HookChange {
  const file = settingsFile(root);
  if (!fs.existsSync(file)) return { ok: true, file, installed: [], removed: 0 };
  const read = readSettings(file);
  if (!read.ok) return read;
  const { settings, removed } = withoutOurs(read.settings);
  if (removed) write(file, settings);
  return { ok: true, file, installed: [], removed };
}

export interface HookStatus {
  file: string;
  readable: boolean;
  hooks: { name: HookName; installed: boolean; command?: string; strict?: boolean; runs?: boolean }[];
}

/** Which of Rerunix's hooks are installed, and whether each still points to a Rerunix that is there. */
export function hookStatus(root: string): HookStatus {
  const file = settingsFile(root);
  const read = readSettings(file);
  const groups = read.ok ? read.settings.hooks ?? {} : {};
  return {
    file,
    readable: read.ok,
    hooks: HOOKS.map((h) => {
      const command = (Array.isArray(groups[h.event]) ? groups[h.event] : []).flatMap((g) => (Array.isArray(g?.hooks) ? g.hooks : [])).map((x) => x?.command).find((c) => isOurs(c) && c!.match(OURS)![1] === h.name);
      if (!command) return { name: h.name, installed: false };
      const bin = [...command.matchAll(/"((?:[^"\\]|\\.)*)"|(\S+)/g)].map((m) => (m[1] ?? m[2]).replace(/\\(.)/g, "$1"))[1];
      return { name: h.name, installed: true, command, strict: /\s--strict\b/.test(command), runs: !!bin && fs.existsSync(bin) };
    }),
  };
}

export function statusText(s: HookStatus): string[] {
  if (!s.readable) return [`${s.file} can't be read as JSON, so Rerunix can't tell which hooks are on.`];
  const on = s.hooks.filter((h) => h.installed);
  if (!on.length) return ["Rerunix's hooks are not installed in this repo. Install them with: npx rerunix hooks install"];
  const out = [`Rerunix's hooks in ${s.file}:`];
  for (const h of s.hooks) {
    const what = HOOKS.find((x) => x.name === h.name)!.what;
    out.push(`  ${h.name}: ${!h.installed ? "not installed" : h.runs ? "on" : "on, but it points to a Rerunix that is no longer there. Install again."}${h.strict ? " (strict)" : ""} · ${what}`);
  }
  return out;
}

/* ---------- Proof from the session logs ---------- */

/** Where one hook run is written: the log file and its line. */
export interface HookRunAt {
  file: string;
  line: number;
  at?: string;
}

/** What the session logs show for one of Rerunix's hooks: how often it ran, how it ended, and how long Claude Code waited. */
export interface HookProof {
  name: HookName;
  runs: number;
  sessions: number;
  /** Runs that did not end well, by how they ended. */
  notOk: Partial<Record<"failed" | "blocked" | "timed out" | "cancelled", number>>;
  /** Runs the log gives a time for. Older logs give none for some Stop hooks. */
  timed: number;
  totalMs: number;
  medianMs?: number;
  longestMs?: number;
  first?: HookRunAt;
  last?: HookRunAt;
}

export interface HookProofs {
  /** Sessions read: every session that ran in this repo. */
  sessionsRead: number;
  hooks: HookProof[];
}

/** Reads Rerunix's own hook runs out of the sessions, and only them. Other hooks are not counted or shown. */
export function hookProof(sessions: SessionRead[]): HookProofs {
  const hooks = HOOKS.map((h): HookProof => {
    const runs = sessions.flatMap((s) => (s.hooks ?? []).filter((r) => r.command.match(OURS)?.[1] === h.name).map((r) => ({ ...r, file: s.file, session: s.id })));
    runs.sort((a, b) => ((a.at ?? "") < (b.at ?? "") ? -1 : (a.at ?? "") > (b.at ?? "") ? 1 : 0));
    const ms = runs.map((r) => r.ms).filter((m): m is number => typeof m === "number").sort((a, b) => a - b);
    const notOk: HookProof["notOk"] = {};
    for (const r of runs) if (r.outcome !== "ran") notOk[r.outcome] = (notOk[r.outcome] ?? 0) + 1;
    const at = (r: (typeof runs)[number]): HookRunAt => ({ file: r.file, line: r.line, ...(r.at ? { at: r.at } : {}) });
    return {
      name: h.name,
      runs: runs.length,
      sessions: new Set(runs.map((r) => r.session)).size,
      notOk,
      timed: ms.length,
      totalMs: ms.reduce((a, b) => a + b, 0),
      ...(ms.length ? { medianMs: ms.length % 2 ? ms[(ms.length - 1) / 2] : Math.round((ms[ms.length / 2 - 1] + ms[ms.length / 2]) / 2), longestMs: ms[ms.length - 1] } : {}),
      ...(runs.length ? { first: at(runs[0]), last: at(runs[runs.length - 1]) } : {}),
    };
  });
  return { sessionsRead: sessions.length, hooks };
}

/** What the app and the MCP server answer about the hooks: which are on, and, once the person allowed it, what the logs show. */
export type HooksReport = { status: HookStatus } & ({ logs: "read"; proof: HookProofs } | { logs: "not-allowed"; next: string });

export function hooksReport(root: string): HooksReport {
  const status = hookStatus(root);
  if (sessionLogsAllowed(root) !== true)
    return { status, logs: "not-allowed", next: "Rerunix has not been allowed to read past sessions. The person can allow it in the Rerunix app, or run: npx rerunix hooks status --yes" };
  return { status, logs: "read", proof: hookProof(readSessions({ root, all: true })) };
}

const secs = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

export function proofText(p: HookProofs, where: (file: string) => string = (f) => f): string[] {
  const out = [`From this repo's session logs (${p.sessionsRead === 1 ? "1 session" : `${p.sessionsRead} sessions`} read):`];
  for (const h of p.hooks) {
    if (!h.runs) {
      out.push(`  ${h.name}: no run in the logs yet.`);
      continue;
    }
    const ran = `ran ${h.runs === 1 ? "once" : `${h.runs} times`} in ${h.sessions === 1 ? "1 session" : `${h.sessions} sessions`}`;
    const time = h.timed
      ? `A typical run took ${secs(h.medianMs!)} (the median), the longest ${secs(h.longestMs!)}, ${secs(h.totalMs)} in all${h.timed < h.runs ? ` (the log gives a time for ${h.timed} of ${h.runs} runs)` : ""}`
      : "The log gives no time for these runs";
    const bad = Object.entries(h.notOk).map(([k, n]) => `${n} ${k}`);
    out.push(`  ${h.name}: ${ran}. ${time}.${bad.length ? ` Not ok: ${bad.join(", ")}.` : ""}`);
    out.push(`    Last run: ${where(h.last!.file)}:${h.last!.line}${h.last!.at ? ` at ${h.last!.at}` : ""}`);
  }
  return out;
}

/* ---------- The hooks themselves ---------- */

/** What Claude Code sends a hook on stdin. Only these fields are read. */
export interface HookInput {
  session_id?: string;
  transcript_path?: string;
  cwd?: string;
  hook_event_name?: string;
  tool_name?: string;
  tool_input?: { file_path?: unknown };
  stop_hook_active?: boolean;
}

/** What a hook prints. Nothing printed means nothing to say. */
export type HookOutput = Record<string, unknown> | null;

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

function projectSkills(root: string): string[] {
  const dir = path.join(root, ".claude", "skills");
  let names: string[];
  try {
    names = fs.readdirSync(dir).sort();
  } catch {
    return [];
  }
  return names.map((n) => path.join(dir, n, "SKILL.md")).filter((f) => fs.existsSync(f));
}

export function sessionStartHook(root: string): HookOutput {
  const broken = projectSkills(root)
    .map((f) => checkSkill(path.basename(path.dirname(f)), f))
    .filter((r) => r.fails.length);
  if (!broken.length) return null;
  const lines = [`Rerunix checked this repo's skills: ${plural(broken.length, "skill")} ${broken.length === 1 ? "has" : "have"} a problem Claude Code will trip on.`];
  for (const r of broken) for (const f of r.fails) lines.push(`- ${r.skillId}: ${f.message}`);
  return { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: lines.join("\n") } };
}

export function postEditHook(root: string, input: HookInput): HookOutput {
  const file = typeof input.tool_input?.file_path === "string" ? path.resolve(root, input.tool_input.file_path) : "";
  if (path.basename(file) !== "SKILL.md" || !fs.existsSync(file)) return null;
  const r = checkSkill(path.basename(path.dirname(file)), file);
  if (!r.fails.length) return null;
  const rel = path.relative(root, file);
  const lines = [`Rerunix checked the SKILL.md you just edited (${rel.startsWith("..") ? file : rel}). Claude Code will trip on it:`, ...r.fails.map((f) => `- ${f.message}`)];
  return { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: lines.join("\n") } };
}

/** The verdicts of one ended turn: one per skill loaded in the session whose lines came up on that turn. */
export function judgeTurn(root: string, transcript: string): { skillId: string; verdict: RunVerdict }[] {
  const session = readSessionFile(transcript);
  if (!session) return [];
  const main = session.events.filter((e) => !e.agent);
  if (!main.length) return [];
  const turn = Math.max(...main.map((e) => e.turn));
  const seen = new Set<string>();
  const out: { skillId: string; verdict: RunVerdict }[] = [];
  for (const e of session.events) {
    if (e.type !== "skill-loaded" || !e.dir || seen.has(e.dir)) continue;
    seen.add(e.dir);
    const file = path.join(e.dir, "SKILL.md");
    if (!fs.existsSync(file)) continue;
    const name = e.name.slice(e.name.lastIndexOf(":") + 1);
    const v = judgeRun(judgeContext({ id: path.basename(e.dir), name, file }, root), { session, source: "live", side: "with", turn });
    // A skill loaded on an earlier turn and not used on this one has nothing to say about it.
    if (v.window.events > 0 && v.totals.passed + v.totals.failed > 0) out.push({ skillId: path.basename(e.dir), verdict: v });
  }
  return out;
}

const unbacked = (v: RunVerdict) => [
  ...v.claims.filter((c) => c.state !== "backed" && !c.fixedLater).map((c) => `you said "${c.sentence}", but \`${c.command}\` ${c.state === "not in the log" ? "never ran" : "failed the last time it ran"}`),
  ...v.doneSaid.filter((d) => d.state !== "check passed first" && !d.fixedLater).map((d) => `you said it was done, but the skill's check \`${d.check}\` ${d.state === "check never ran" ? "never ran" : "failed the last time it ran"}`),
];

export function stopHook(root: string, input: HookInput, opts: { strict?: boolean } = {}): HookOutput {
  if (!input.transcript_path) return null;
  const judged = judgeTurn(root, input.transcript_path);
  for (const j of judged) saveRuns(j.skillId, [j.verdict], root);
  const out = stopOutput(judged.map((j) => j.verdict), { strict: opts.strict, stopHookActive: input.stop_hook_active === true });
  // Whatever a Stop hook says makes Claude go on, so the same words twice would loop: say each thing once per session.
  return out && !toldBefore(root, input.session_id ?? input.transcript_path, JSON.stringify(out)) ? out : null;
}

const toldFile = (root: string) => path.join(root, ".rerunix", "hooks", "told.json");

/** True when this session was told exactly this before. Keeps the last 200 sessions. */
function toldBefore(root: string, session: string, said: string): boolean {
  let told: Record<string, string> = {};
  try {
    told = JSON.parse(fs.readFileSync(toldFile(root), "utf8"));
  } catch {
    /* nothing told yet */
  }
  if (told[session] === said) return true;
  delete told[session];
  told[session] = said;
  const kept = Object.fromEntries(Object.entries(told).slice(-200));
  fs.mkdirSync(path.dirname(toldFile(root)), { recursive: true });
  fs.writeFileSync(toldFile(root), JSON.stringify(kept) + "\n");
  return false;
}

/** What the stop hook tells Claude about the verdicts of its turn. */
export function stopOutput(verdicts: RunVerdict[], opts: { strict?: boolean; stopHookActive?: boolean }): HookOutput {
  // Claude is already going on because a stop hook spoke: anything more would start a loop. The verdict is kept anyway.
  if (opts.stopHookActive) return null;
  // Strict: a "done" or an "I ran" the log doesn't back sends Claude back to it, once. Never when a stop hook already did.
  const owed = verdicts.flatMap((v) => unbacked(v).map((u) => `${v.skill}: ${u}`));
  if (opts.strict && owed.length && !opts.stopHookActive)
    return { decision: "block", reason: `Rerunix checked this turn against the log. ${owed.join("; ")}. Run it and report what it says, or say plainly that it did not run.` };
  // Only what is still wrong at the end of the turn: a claim fixed later in the turn is kept in the verdict, not repeated to Claude.
  const templateMissed = (v: RunVerdict) => !!v.output?.template && (v.output.template.missing.length > 0 || v.output.template.blanksLeft.length > 0);
  const failed = verdicts.filter((v) => v.lines.some((l) => l.state === "skipped" || l.state === "broken") || v.outputTests.some((t) => !t.pass) || templateMissed(v) || unbacked(v).length > 0);
  if (!failed.length) return null;
  const text = ["Rerunix judged this turn with each skill's proven tests:", ...failed.flatMap((v) => verdictText(v))].join("\n");
  return { hookSpecificOutput: { hookEventName: "Stop", additionalContext: text } };
}

/** Runs one hook from its stdin text. Never throws: any error means no output. */
export function runHook(name: string, stdin: string, opts: { root?: string; strict?: boolean } = {}): HookOutput {
  try {
    const input = (stdin.trim() ? JSON.parse(stdin) : {}) as HookInput;
    const root = opts.root ?? process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd();
    if (name === "session-start") return sessionStartHook(root);
    if (name === "post-edit") return postEditHook(root, input);
    if (name === "stop") return stopHook(root, input, { strict: opts.strict });
    return null;
  } catch {
    return null;
  }
}
