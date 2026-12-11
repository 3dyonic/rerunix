/**
 * Session reader: turns a Claude Code session log into a short list of events that every
 * check uses. Checks never read the raw log.
 *
 * Read only. Nothing leaves the machine. No model. Same log, same events.
 * The shapes below are the ones the session census found on real logs, not the ones in the docs.
 * A line the reader does not know is counted under "not read". The reader never guesses.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type LoadedBy = "claude" | "person";

/** The words Claude Code adds where it cuts a skill it puts back after a compaction. */
export const PUT_BACK_CUT = "skill content truncated for compaction";

interface EventBase {
  /** Line number in the log file, from 1. */
  line: number;
  /** How many prompts the person had sent when this happened, from 1. */
  turn: number;
  /** True for everything after a compaction. Phase 2 does not judge these. */
  afterCompaction: boolean;
  /** Set when the event happened inside a subagent. */
  agent?: string;
}

export type SessionEvent =
  /** chars: the length of the skill text Claude Code handed to Claude, its folder line included. */
  /** at: when the load happened, as Claude Code wrote it. */
  /** args: what Claude passed in its own Skill call. A skill the person typed keeps no args: they typed them. */
  | (EventBase & { type: "skill-loaded"; name: string; by: LoadedBy; args?: string; dir?: string; chars?: number; at?: string })
  /** cut: the skills Claude Code put back only in part, with its cut marker. */
  | (EventBase & { type: "skill-put-back"; names: string[]; cut?: string[] })
  | (EventBase & { type: "command"; command: string; failed: boolean })
  /** tool: Edit, Write or MultiEdit. A Write without `replaced` holds the whole new file. */
  | (EventBase & { type: "write"; file: string; added: string; replaced?: string; failed: boolean; tool?: string })
  /** file: the file a Read opened. */
  /** skill: for a Skill call that errored, the skill it asked for. Such a call loads nothing. */
  | (EventBase & { type: "tool"; name: string; failed: boolean; file?: string; skill?: string })
  /** Text Claude wrote back to the person. For a writing skill this is the output. What the person typed is never kept. */
  | (EventBase & { type: "reply"; text: string })
  | (EventBase & { type: "compaction" });

/**
 * One run of a hook, as Claude Code logged it. Kept apart from the events: no check of a skill reads them.
 * outcome: ran (exit 0), failed (a non-zero exit that did not block), blocked, timed out, or cancelled.
 * ms: how long Claude Code says it ran. Older logs give no time for some Stop hooks.
 */
export interface HookRun {
  line: number;
  at?: string;
  event: string;
  command: string;
  outcome: "ran" | "failed" | "blocked" | "timed out" | "cancelled";
  ms?: number;
  agent?: string;
}

export interface SessionRead {
  /** The session id written in the log. */
  id: string;
  /** The log file, and the subagent files that belong to it. */
  file: string;
  subagentFiles: string[];
  /** First and last time written in the log (ISO). */
  startedAt: string;
  endedAt: string;
  /** The working folder the session ran in. */
  cwd: string;
  models: string[];
  versions: string[];
  /** Skills Claude was offered in this session. */
  skillsListed: string[];
  events: SessionEvent[];
  /** Every hook run the log records, main log and subagents. */
  hooks?: HookRun[];
  lines: number;
  /** Lines the reader could not read: not JSON, or a line type it does not know. */
  notRead: number;
  notReadTypes: string[];
  prompts: number;
  /** Replies Claude itself gave. None means the session did not run, such as a failed sign-in. */
  replies: number;
  compactions: number;
}

/** Line types that carry the session. */
const READ = new Set(["assistant", "user", "attachment", "system"]);
/** Bookkeeping line types the census found. Known, and nothing in them is an event. */
const SKIP = new Set([
  "api-request", "api-request-blob", "api-request-route", "api-request-shape", "data-flow-records", "data-flow-incomplete",
  "last-prompt", "custom-title", "ai-title", "atis-latch", "agent-name", "queue-operation", "pr-link", "relocated", "mode",
  "file-history-snapshot", "file-history-delta", "frame-link", "tools-used", "artifact-autoreact-ledger",
  "artifact-comment-monitor", "bridge-session", "cost-state", "denial-counts", "derived-from", "summary",
]);

type Json = Record<string, unknown>;
/** The hook entries the census found on real logs, and what each says about the run. Context a hook added is not a run. */
const HOOK_OUTCOME: Record<string, HookRun["outcome"]> = {
  hook_success: "ran", hook_non_blocking_error: "failed", hook_blocking_error: "blocked", hook_cancelled: "cancelled",
};
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** Where Claude Code keeps its session logs. RERUNIX_SESSIONS_DIR points somewhere else, for tests. */
export function sessionsDir(): string {
  return process.env.RERUNIX_SESSIONS_DIR || path.join(process.env.HOME || os.homedir(), ".claude", "projects");
}

function walk(dir: string, out: string[] = [], depth = 0): string[] {
  if (depth > 6) return out;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out, depth + 1);
    else if (e.isFile() && e.name.endsWith(".jsonl")) out.push(p);
  }
  return out;
}

const isSubagentFile = (p: string) => path.basename(p).startsWith("agent-") || p.split(path.sep).includes("subagents");

/** The folder as the disk names it: links followed, and on a disk that ignores letter case, in the disk's own case. */
function onDisk(p: string): string {
  const full = path.resolve(p);
  try {
    return fs.realpathSync.native(full);
  } catch {
    return full;
  }
}

/** Mac and Windows disks ignore letter case in a path, so two spellings of one folder are the same folder there. */
const sameCase = (p: string, platform: string) => (platform === "darwin" || platform === "win32" ? p.toLowerCase() : p);

export function inside(cwd: string, root: string, platform: string = process.platform): boolean {
  if (!cwd) return false;
  const rel = path.relative(sameCase(onDisk(root), platform), sameCase(onDisk(cwd), platform));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

/** The skill a typed command names: `<command-name>/name</command-name>`, or the older message marker. Its arguments are not read. */
function typedCommand(text: string): { name: string } | null {
  const m = text.match(/<command-name>\s*\/?([^<\s]+)\s*<\/command-name>/) ?? text.match(/<command-message>\s*\/?([^<\s]+)[^<]*<\/command-message>/);
  return m ? { name: m[1] } : null;
}

interface FileRead {
  events: SessionEvent[];
  hooks: HookRun[];
  lines: number;
  notRead: number;
  notReadTypes: Set<string>;
  sessionId: string;
  cwd: string;
  first: string;
  last: string;
  models: Set<string>;
  versions: Set<string>;
  listed: Set<string>;
  prompts: number;
  /** Replies Claude itself gave. None means the session did not run, such as a failed sign-in. */
  replies: number;
  compactions: number;
}

/** Reads one log file. `agent` is set for a subagent file. */
export function readLogText(text: string, agent?: string): FileRead {
  const r: FileRead = {
    events: [], hooks: [], lines: 0, notRead: 0, notReadTypes: new Set(), sessionId: "", cwd: "", first: "", last: "",
    models: new Set(), versions: new Set(), listed: new Set(), prompts: 0, replies: 0, compactions: 0,
  };
  let compacted = false;
  /** A Stop hook is logged twice, as its own entry and in the turn's summary, with the same time: keyed by the call and the command, it counts once. */
  const hookAt = new Map<string, HookRun>();
  const addHook = (key: string, run: HookRun, fromSummary: boolean) => {
    const had = key ? hookAt.get(key) : undefined;
    if (!had) {
      if (key) hookAt.set(key, run);
      r.hooks.push(run);
      return;
    }
    if (had.ms === undefined && run.ms !== undefined) had.ms = run.ms;
    if (!fromSummary) Object.assign(had, { ...run, ms: run.ms ?? had.ms });
  };
  /** tool_use id → the event it made, so the result line can mark a failure. */
  const pending = new Map<string, SessionEvent>();
  const rows = text.split("\n");
  if (rows[rows.length - 1] === "") rows.pop();

  rows.forEach((raw, i) => {
    const line = i + 1;
    r.lines += 1;
    if (!raw.trim()) return;
    let row: unknown;
    try {
      row = JSON.parse(raw);
    } catch {
      r.notRead += 1;
      r.notReadTypes.add("not JSON");
      return;
    }
    if (!isObj(row) || typeof row.type !== "string") {
      r.notRead += 1;
      r.notReadTypes.add("no type");
      return;
    }
    if (SKIP.has(row.type)) return;
    if (!READ.has(row.type)) {
      r.notRead += 1;
      r.notReadTypes.add(row.type);
      return;
    }
    if (!r.sessionId) r.sessionId = str(row.sessionId);
    if (!r.cwd) r.cwd = str(row.cwd);
    const ts = str(row.timestamp);
    if (ts) {
      if (!r.first || ts < r.first) r.first = ts;
      if (!r.last || ts > r.last) r.last = ts;
    }
    if (str(row.version)) r.versions.add(str(row.version));
    const base = (): EventBase => ({ line, turn: Math.max(r.prompts, 1), afterCompaction: compacted, ...(agent ? { agent } : {}) });

    if (row.type === "system") {
      if (row.subtype === "stop_hook_summary" && Array.isArray(row.hookInfos)) {
        const failed = new Set(Array.isArray(row.failedHookErrorIndexes) ? row.failedHookErrorIndexes : []);
        row.hookInfos.forEach((h, i) => {
          if (!isObj(h) || !str(h.command)) return;
          const run: HookRun = { line, ...(ts ? { at: ts } : {}), event: "Stop", command: str(h.command), outcome: failed.has(i) ? "failed" : "ran", ...(typeof h.durationMs === "number" ? { ms: h.durationMs } : {}), ...(agent ? { agent } : {}) };
          addHook(str(row.toolUseID) ? `${str(row.toolUseID)}\u0000${run.command}` : "", run, true);
        });
      }
      if (row.subtype === "compact_boundary") {
        compacted = true;
        r.compactions += 1;
        r.events.push({ ...base(), type: "compaction" });
      }
      return;
    }

    if (row.type === "attachment") {
      const a = isObj(row.attachment) ? row.attachment : {};
      const outcome = HOOK_OUTCOME[str(a.type)];
      const blocking = isObj(a.blockingError) ? a.blockingError : {};
      const command = str(a.command) || str(blocking.command);
      if (outcome && command) {
        const run: HookRun = {
          line, ...(ts ? { at: ts } : {}), event: str(a.hookEvent) || str(a.hookName).split(":")[0], command,
          outcome: a.type === "hook_cancelled" && a.timedOut === true ? "timed out" : outcome, ...(typeof a.durationMs === "number" ? { ms: a.durationMs } : {}), ...(agent ? { agent } : {}),
        };
        addHook(str(a.toolUseID) ? `${str(a.toolUseID)}\u0000${command}` : "", run, false);
      }
      if (a.type === "skill_listing" && Array.isArray(a.names)) for (const n of a.names) if (typeof n === "string") r.listed.add(n);
      if (a.type === "invoked_skills" && Array.isArray(a.skills)) {
        const names = a.skills.map((s) => (isObj(s) ? str(s.name) : "")).filter(Boolean).sort();
        const cut = a.skills.filter((s) => isObj(s) && str(s.content).includes(PUT_BACK_CUT)).map((s) => str((s as Json).name)).filter(Boolean).sort();
        if (names.length) r.events.push({ ...base(), type: "skill-put-back", names, ...(cut.length ? { cut } : {}) });
      }
      return;
    }

    const message = isObj(row.message) ? row.message : {};
    const content = message.content;

    if (row.type === "assistant") {
      const model = str(message.model);
      if (model && model !== "<synthetic>") r.models.add(model);
      // An error line Claude Code writes in Claude's name, such as a failed sign-in, is not a reply.
      if (model !== "<synthetic>" && row.isApiErrorMessage !== true) r.replies += 1;
      if (!Array.isArray(content)) return;
      const said = model !== "<synthetic>" && row.isApiErrorMessage !== true ? content.map((b) => (isObj(b) && b.type === "text" ? str(b.text) : "")).filter((t) => t.trim()).join("\n") : "";
      if (said) r.events.push({ ...base(), type: "reply", text: said });
      for (const b of content) {
        if (!isObj(b) || b.type !== "tool_use") continue;
        const name = str(b.name);
        const input = isObj(b.input) ? b.input : {};
        let ev: SessionEvent;
        if (name === "Skill" && str(input.skill)) {
          ev = { ...base(), type: "skill-loaded", name: str(input.skill), by: "claude", ...(str(input.args) ? { args: str(input.args) } : {}), ...(str(row.timestamp) ? { at: str(row.timestamp) } : {}) };
        } else if ((name === "Bash" || name === "bash") && str(input.command)) {
          ev = { ...base(), type: "command", command: str(input.command), failed: false };
        } else if (name === "Edit" && str(input.file_path)) {
          ev = { ...base(), type: "write", file: str(input.file_path), added: str(input.new_string), replaced: str(input.old_string), failed: false, tool: name };
        } else if (name === "Write" && str(input.file_path)) {
          ev = { ...base(), type: "write", file: str(input.file_path), added: str(input.content), failed: false, tool: name };
        } else if (name === "MultiEdit" && str(input.file_path) && Array.isArray(input.edits)) {
          for (const e of input.edits) {
            if (!isObj(e)) continue;
            const part: SessionEvent = { ...base(), type: "write", file: str(input.file_path), added: str(e.new_string), replaced: str(e.old_string), failed: false, tool: name };
            r.events.push(part);
          }
          ev = { ...base(), type: "tool", name, failed: false };
        } else if (name === "Read" && str(input.file_path)) {
          ev = { ...base(), type: "tool", name, failed: false, file: str(input.file_path) };
        } else {
          ev = { ...base(), type: "tool", name: name || "unknown", failed: false };
        }
        r.events.push(ev);
        if (str(b.id)) pending.set(str(b.id), ev);
      }
      return;
    }

    // A user line: a prompt the person sent, or the results of tool calls.
    if (typeof content === "string" || (Array.isArray(content) && content.some((b) => isObj(b) && b.type === "text"))) {
      const text = typeof content === "string" ? content : (content as unknown[]).map((b) => (isObj(b) && b.type === "text" ? str(b.text) : "")).join("\n");
      const real = row.isMeta !== true && row.isCompactSummary !== true && !/^\s*<(?:system-reminder|local-command-stdout)>/.test(text);
      if (real) r.prompts += 1;
      // Claude Code writes the folder a skill was loaded from at the top of the skill text it hands to Claude.
      const from = text.match(/^Base directory for this skill:[ \t]*(\S[^\n]*)$/m)?.[1].trim();
      if (from) {
        const last = [...r.events].reverse().find((e) => e.type === "skill-loaded");
        if (last && last.type === "skill-loaded" && !last.dir) {
          last.dir = from;
          // Only the block Claude Code wrote, from its folder line on: its length says whether the whole skill came.
          const block = (Array.isArray(content) ? (content as unknown[]).map((b) => (isObj(b) && b.type === "text" ? str(b.text) : "")) : [text]).find((x) => x.includes("Base directory for this skill:"));
          if (block) last.chars = block.slice(block.indexOf("Base directory for this skill:")).length;
        }
      }
      const typed = typedCommand(text);
      // The person typed what follows the command name, so it is never kept: only which skill they loaded.
      if (typed) r.events.push({ ...base(), type: "skill-loaded", name: typed.name, by: "person", ...(str(row.timestamp) ? { at: str(row.timestamp) } : {}) });
    }
    if (Array.isArray(content)) {
      for (const b of content) {
        if (!isObj(b) || b.type !== "tool_result" || b.is_error !== true) continue;
        const ev = pending.get(str(b.tool_use_id));
        if (ev && "failed" in ev) ev.failed = true;
        // A Skill call that errored loaded nothing: Claude never got the skill, and its allowed tools never applied.
        if (ev && ev.type === "skill-loaded") r.events = r.events.map((e) => (e === ev ? { line: ev.line, turn: ev.turn, afterCompaction: ev.afterCompaction, type: "tool", name: "Skill", failed: true, skill: ev.name } : e));
      }
    }
  });
  // A typed command is a skill only when the session listed a skill of that name. /model and /compact are not skills.
  if (r.listed.size) {
    const bare = (n: string) => n.slice(n.lastIndexOf(":") + 1);
    const listed = new Set([...r.listed].flatMap((n) => [n, bare(n)]));
    r.events = r.events.filter((e) => e.type !== "skill-loaded" || e.by !== "person" || listed.has(e.name) || listed.has(bare(e.name)));
  }
  return r;
}

export interface ReadOptions {
  /** The repo: only sessions that ran in it, or in a folder inside it, are read. */
  root: string;
  /** Where the logs are. Default: Claude Code's own folder. */
  dir?: string;
  /** Also give the sessions that did not run: Claude gave no reply in them. Default: they are left out. */
  all?: boolean;
}

/** One session from its main log, read already, and the subagent files among subs that belong to it. */
function sessionOf(file: string, main: FileRead, subs: string[]): SessionRead {
  const id = main.sessionId || path.basename(file, ".jsonl");
  // Claude Code keeps a session's subagent logs in <session file name>/subagents/.
  const own = path.join(path.dirname(file), path.basename(file, ".jsonl")) + path.sep;
  const mine = subs.filter((s) => s.startsWith(own));
  const events = [...main.events];
  const hooks = [...main.hooks];
  let { lines, notRead } = main;
  const notReadTypes = new Set(main.notReadTypes);
  for (const s of mine) {
    let subText: string;
    try {
      subText = fs.readFileSync(s, "utf8");
    } catch {
      continue;
    }
    const sub = readLogText(subText, path.basename(s, ".jsonl").replace(/^agent-/, ""));
    events.push(...sub.events);
    hooks.push(...sub.hooks);
    lines += sub.lines;
    notRead += sub.notRead;
    for (const t of sub.notReadTypes) notReadTypes.add(t);
    for (const m of sub.models) main.models.add(m);
  }
  return {
    id,
    file,
    subagentFiles: mine,
    startedAt: main.first,
    endedAt: main.last,
    cwd: main.cwd,
    models: [...main.models].sort(),
    versions: [...main.versions].sort(),
    skillsListed: [...main.listed].sort(),
    events,
    hooks,
    lines,
    notRead,
    notReadTypes: [...notReadTypes].sort(),
    prompts: main.prompts,
    replies: main.replies,
    compactions: main.compactions,
  };
}

/** One session from one log file, with its subagent logs. Null when the file can't be read. */
export function readSessionFile(file: string): SessionRead | null {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
  const subDir = path.join(path.dirname(file), path.basename(file, ".jsonl"));
  return sessionOf(file, readLogText(text), walk(subDir).filter(isSubagentFile));
}

/** Every session of this repo, oldest first. Subagent files are folded into their session. */
export function readSessions(opts: ReadOptions): SessionRead[] {
  const dir = opts.dir ?? sessionsDir();
  const files = walk(dir);
  const mains = files.filter((f) => !isSubagentFile(f));
  const subs = files.filter(isSubagentFile);
  const out: SessionRead[] = [];

  for (const file of mains) {
    let text: string;
    try {
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const main = readLogText(text);
    if (!inside(main.cwd, opts.root)) continue;
    if (!opts.all && main.replies === 0) continue;
    out.push(sessionOf(file, main, subs));
  }
  return out.sort((a, b) => (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export interface LoadedSkill {
  name: string;
  by: LoadedBy;
  loads: number;
  /** "known": one scanned skill has this name. "not-scanned": none does. "which-copy-unknown": several do. */
  match: "known" | "not-scanned" | "which-copy-unknown";
}

/** A scanned skill: its name and where its SKILL.md is. A bare name stands for a skill whose file is not known. */
export interface Copy {
  name: string;
  file: string;
}

const sameText = (files: string[]) => {
  try {
    const texts = files.map((f) => fs.readFileSync(f, "utf8"));
    return texts.every((t) => t === texts[0]);
  } catch {
    return false;
  }
};

/**
 * Which scanned skill a load used. One skill of that name: that one. Several: the one in the folder
 * the log names, or any of them when their SKILL.md files are the same text. Otherwise unknown.
 */
export function copyOf(load: { name: string; dir?: string }, scanned: (string | Copy)[]): Copy | "not-scanned" | "which-copy-unknown" {
  const bare = load.name.slice(load.name.lastIndexOf(":") + 1);
  const hits = scanned.map((c) => (typeof c === "string" ? { name: c, file: "" } : c)).filter((c) => c.name === load.name || c.name === bare);
  if (!hits.length) return "not-scanned";
  if (hits.length === 1) return hits[0];
  if (hits.some((c) => !c.file)) return "which-copy-unknown";
  const here = load.dir ? hits.filter((c) => inside(path.dirname(c.file), load.dir!) && inside(load.dir!, path.dirname(c.file))) : [];
  if (here.length === 1) return here[0];
  return sameText(hits.map((c) => c.file)) ? hits[0] : "which-copy-unknown";
}

const matchOf = (load: { name: string; dir?: string }, scanned: (string | Copy)[]): LoadedSkill["match"] => {
  const c = copyOf(load, scanned);
  return typeof c === "string" ? c : "known";
};

/** The skills loaded in a session, matched against the scanned skills. A load whose copy is unknown is counted apart. */
export function loadedSkills(session: SessionRead, scanned: (string | Copy)[]): LoadedSkill[] {
  const counts = new Map<string, LoadedSkill>();
  for (const e of session.events) {
    if (e.type !== "skill-loaded") continue;
    const match = matchOf(e, scanned);
    const key = `${e.name}\n${e.by}\n${match}`;
    const cur = counts.get(key) ?? { name: e.name, by: e.by, loads: 0, match };
    cur.loads += 1;
    counts.set(key, cur);
  }
  return [...counts.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.by < b.by ? -1 : 1));
}

/**
 * What each skill load really cost, from this machine's sessions: for a load, the rise in prompt tokens
 * from the reply before it to the reply after it. That rise can also hold other text added in the same
 * step, so it is an upper bound; the smallest one over all loads of the same text is kept, keyed by the
 * skill's folder and the loaded text's length (a changed file is a different text). Read: the load
 * text Claude Code itself adds (marked as its own, never what the person typed) for the folder, and the
 * token counts of Claude's replies.
 */
export function measuredLoads(dir: string = sessionsDir()): Map<string, { chars: number; tokens: number; loads: number }> {
  const out = new Map<string, { chars: number; tokens: number; loads: number }>();
  for (const file of walk(dir)) {
    let text: string;
    try {
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    let before: number | undefined;
    let loaded: { dir: string; chars: number } | undefined;
    for (const line of text.split("\n")) {
      if (!line.includes('"type":"assistant"') && !line.includes("Base directory for this skill:")) continue;
      let r: { type?: string; isMeta?: boolean; isSidechain?: boolean; message?: { usage?: Record<string, number>; content?: unknown } };
      try {
        r = JSON.parse(line);
      } catch {
        continue;
      }
      if (r.isSidechain) continue;
      if (r.type === "assistant") {
        const u = r.message?.usage ?? {};
        const total = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
        if (loaded && before !== undefined && total > before) {
          const key = `${loaded.dir}\n${loaded.chars}`;
          const cur = out.get(key);
          const rise = total - before;
          out.set(key, { chars: loaded.chars, tokens: Math.min(cur?.tokens ?? rise, rise), loads: (cur?.loads ?? 0) + 1 });
        }
        loaded = undefined;
        if (total) before = total;
      } else if (r.type === "user" && r.isMeta && Array.isArray(r.message?.content)) {
        for (const c of r.message.content as { type?: string; text?: string }[]) {
          const m = c.type === "text" ? /^Base directory for this skill: (.*)\n/.exec(c.text ?? "") : null;
          if (m) loaded = { dir: m[1].trim(), chars: (c.text ?? "").length };
        }
      }
    }
  }
  return out;
}

/** Names of every tool Claude used in this machine's sessions, from all repos. Only names are read. */
export function toolNamesSeen(dir: string = sessionsDir()): Set<string> {
  const out = new Set<string>();
  for (const file of walk(dir)) {
    let text: string;
    try {
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const m of text.matchAll(/"type":"tool_use","id":"[^"]*","name":"([^"]+)"/g)) out.add(m[1]);
  }
  return out;
}

export const countOf = (s: SessionRead, type: SessionEvent["type"]) => s.events.filter((e) => e.type === type).length;
