/**
 * Skill doctor's report next to Rerunix's own reading, for the same skills.
 *
 * Claude Code's /skill-doctor prints a table: each skill's listing cost, its tokens over 7 days, its uses and
 * when it was last used. Claude Code writes that table to the session log as a local command's output (a
 * "system" line), so Rerunix reads it there, never from anything the person typed. Rerunix then counts the
 * same skills' loads in the session logs it may read, and shows both side by side. Where they differ, a fixed
 * rule names the cause, or the row says it is not explained. Nothing is blended into one number.
 */
import fs from "node:fs";
import path from "node:path";
import { inside, readSessions, sessionsDir, type SessionRead } from "./sessions";
import { estimateTokens, loadedChars } from "./skill-findings";

export interface DoctorRow {
  skill: string;
  source: string;
  /** The skill's one-line listing, in tokens, as skill doctor prints it: "~170" or "< 20". Null: not in the current listing. */
  listing: { about: number } | { under: number } | null;
  /** Tokens skill doctor puts on the skill over the last 7 days. Null where it prints a dash. */
  tokens7d: number | null;
  uses: number;
  /** Days since the last use, 0 for today. Null: never used. */
  lastDays: number | null;
}

export interface DoctorReport {
  /** The log file and line it was read from. */
  file: string;
  line: number;
  /** When skill doctor ran, as Claude Code wrote it. */
  at: string;
  cwd: string;
  rows: DoctorRow[];
}

const ANSI = /\x1b\[[0-9;]*m/g;
const HEADER = /^\s*skill\s+source\s+context\s+7d tokens\s+uses\s+last used\s*$/m;
const ROW = /^ {2}(\S+)\s+(\S+)\s+(< ?\d+|~[\d,.]+k?|-)\s+(-|[\d.]+k?)\s+(\d+)×\s+(never|today|yesterday|\d+ days?)\s*$/gm;

const num = (x: string) => (x.endsWith("k") ? Math.round(parseFloat(x) * 1000) : parseFloat(x.replace(/,/g, "")));

/** The rows of a skill doctor table, or null when the text is not one Rerunix knows how to read. */
export function parseDoctorTable(raw: string): DoctorRow[] | null {
  const text = raw.replace(ANSI, "").replace(/<\/?local-command-stdout>/g, "");
  if (!HEADER.test(text)) return null;
  const rows: DoctorRow[] = [];
  for (const m of text.matchAll(ROW)) {
    const ctx = m[3];
    rows.push({
      skill: m[1],
      source: m[2],
      listing: ctx === "-" ? null : ctx.startsWith("<") ? { under: num(ctx.replace(/<\s*/, "")) } : { about: num(ctx.slice(1)) },
      tokens7d: m[4] === "-" ? null : num(m[4]),
      uses: Number(m[5]),
      lastDays: m[6] === "never" ? null : m[6] === "today" ? 0 : m[6] === "yesterday" ? 1 : parseInt(m[6], 10),
    });
  }
  // Every skill line of the table must read, or the shape changed: say so rather than show part of it.
  const lines = text.split("\n").filter((l) => /^ {2}\S+\s+\S+\s+(?:<|~|-)/.test(l) && !HEADER.test(l)).length;
  return rows.length && rows.length === lines ? rows : null;
}

/** The skill doctor reports in the session logs of the folders under root, newest first. Reads only Claude Code's own output lines. */
export function findDoctorReports(root: string, dir = sessionsDir()): { reports: DoctorReport[]; unread: number } {
  const reports: DoctorReport[] = [];
  let unread = 0;
  const walk = (d: string): string[] => {
    let names: fs.Dirent[];
    try {
      names = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return [];
    }
    return names.flatMap((n) => (n.isDirectory() ? walk(path.join(d, n.name)) : n.name.endsWith(".jsonl") ? [path.join(d, n.name)] : []));
  };
  for (const file of walk(dir)) {
    let text: string;
    try {
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    if (!text.includes("Skills loaded this session")) continue;
    text.split("\n").forEach((l, i) => {
      if (!l.includes('"local_command"') || !l.includes("Skills loaded this session")) return;
      let row: { type?: string; subtype?: string; content?: unknown; timestamp?: string; cwd?: string };
      try {
        row = JSON.parse(l);
      } catch {
        return;
      }
      if (row.type !== "system" || row.subtype !== "local_command" || typeof row.content !== "string") return;
      if (!inside(row.cwd ?? "", root)) return;
      const rows = parseDoctorTable(row.content);
      if (!rows) return void (unread += 1);
      reports.push({ file, line: i + 1, at: row.timestamp ?? "", cwd: row.cwd ?? "", rows });
    });
  }
  reports.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return { reports, unread };
}

export type DoctorCause = "older than the logs" | "other folders not read" | "not explained";

export interface DoctorCompareRow {
  skill: string;
  doctor: { uses: number; lastDays: number | null; listing: DoctorRow["listing"]; tokens7d: number | null };
  rerunix: { loads: number; lastDays: number | null; sessions: number; loadTokens: number | null };
  agree: boolean;
  cause?: DoctorCause;
}

export interface DoctorCompare {
  report: { file: string; line: number; at: string; skills: number };
  /** What Rerunix read: the sessions, and the age in days of the oldest one at the report's time. */
  read: { sessions: number; oldestDays: number | null; allFolders: boolean };
  rows: DoctorCompareRow[];
  agree: number;
  never: { doctor: number; rerunix: number; same: boolean };
}

const DAY = 864e5;
const bare = (n: string) => n.slice(n.lastIndexOf(":") + 1);

/**
 * Each skill in the report, its uses and last use next to Rerunix's count of its loads in the sessions given.
 * Days are counted back from when skill doctor ran. loadTokens: Rerunix's estimate of a full load (line 2.04),
 * where the skill's file is known; it is a different cost from the listing and is never compared with it.
 */
export function compareWithDoctor(report: DoctorReport, sessions: SessionRead[], opts: { allFolders: boolean; loadTokens?: Map<string, number> }): DoctorCompare {
  const at = Date.parse(report.at) || Date.now();
  const days = (iso: string) => Math.max(0, Math.floor((at - Date.parse(iso)) / DAY));
  const seen = new Map<string, { loads: number; last: string; sessions: Set<string> }>();
  let oldest = "";
  for (const s of sessions) {
    if (s.startedAt && Date.parse(s.startedAt) <= at && (!oldest || s.startedAt < oldest)) oldest = s.startedAt;
    for (const e of s.events) {
      if (e.type !== "skill-loaded") continue;
      const when = e.at || s.startedAt;
      if (!when || Date.parse(when) > at) continue;
      const k = bare(e.name);
      const v = seen.get(k) ?? { loads: 0, last: "", sessions: new Set<string>() };
      v.loads += 1;
      v.sessions.add(s.id);
      if (when > v.last) v.last = when;
      seen.set(k, v);
    }
  }
  const oldestDays = oldest ? days(oldest) : null;
  const rows = report.rows.map((r): DoctorCompareRow => {
    const v = seen.get(r.skill);
    const mine = { loads: v?.loads ?? 0, lastDays: v ? days(v.last) : null, sessions: v?.sessions.size ?? 0, loadTokens: opts.loadTokens?.get(r.skill) ?? null };
    const agree = mine.loads === r.uses && mine.lastDays === r.lastDays;
    let cause: DoctorCause | undefined;
    if (!agree) {
      // With only this repo read, the other folders come first: the age of the logs can only be judged over all of them.
      if (!opts.allFolders && mine.loads < r.uses) cause = "other folders not read";
      // Skill doctor keeps its own record of uses; Rerunix sees only the logs that still exist.
      else if (r.lastDays !== null && oldestDays !== null && r.lastDays > oldestDays && mine.loads < r.uses) cause = "older than the logs";
      else cause = "not explained";
    }
    return { skill: r.skill, doctor: { uses: r.uses, lastDays: r.lastDays, listing: r.listing, tokens7d: r.tokens7d }, rerunix: mine, agree, ...(cause ? { cause } : {}) };
  });
  const neverDoctor = new Set(report.rows.filter((r) => r.uses === 0).map((r) => r.skill));
  const neverMine = new Set(rows.filter((r) => r.rerunix.loads === 0).map((r) => r.skill));
  return {
    report: { file: report.file, line: report.line, at: report.at, skills: report.rows.length },
    read: { sessions: sessions.length, oldestDays, allFolders: opts.allFolders },
    rows,
    agree: rows.filter((r) => r.agree).length,
    never: { doctor: neverDoctor.size, rerunix: neverMine.size, same: neverDoctor.size === neverMine.size && [...neverDoctor].every((s) => neverMine.has(s)) },
  };
}

const when = (d: number | null) => (d === null ? "never" : d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`);
const uses = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const CAUSE: Record<DoctorCause, string> = {
  "older than the logs": "its use is older than the oldest session log here, and skill doctor keeps its own record",
  "other folders not read": "skill doctor counts every folder on this machine, and Rerunix read only this repo's sessions (add --all-folders to read them all)",
  "not explained": "not explained by a fixed rule",
};

/** What `rerunix doctor` prints. */
export function doctorText(c: DoctorCompare): string[] {
  const out: string[] = [];
  const day = c.report.at.slice(0, 10);
  out.push(`Skill doctor's report of ${day} (${c.report.skills} skills), next to Rerunix's reading of ${uses(c.read.sessions, "session")}${c.read.allFolders ? " in every folder" : " of this repo"}${c.read.oldestDays !== null ? `, the oldest ${when(c.read.oldestDays)}` : ""}.`);
  out.push("");
  out.push(`Uses and last use: the same for ${c.agree} of ${c.rows.length} skills.`);
  for (const r of c.rows.filter((x) => !x.agree)) {
    out.push(`  ${r.skill}: skill doctor ${uses(r.doctor.uses, "use")}, last ${when(r.doctor.lastDays)}. Rerunix ${uses(r.rerunix.loads, "load")}, last ${when(r.rerunix.lastDays)}. Why: ${CAUSE[r.cause ?? "not explained"]}.`);
  }
  out.push(`Never used: skill doctor ${c.never.doctor}, Rerunix ${c.never.rerunix}${c.never.same ? ", the same skills" : ", not the same skills"}.`);
  const used = c.rows.filter((r) => r.doctor.uses || r.rerunix.loads);
  if (used.length) {
    out.push("", "Used skills, the two side by side:");
    for (const r of used) {
      const listing = r.doctor.listing === null ? "not listed now" : "under" in r.doctor.listing ? `under ${r.doctor.listing.under}` : `about ${r.doctor.listing.about}`;
      out.push(`  ${r.skill}`);
      out.push(`    skill doctor: ${uses(r.doctor.uses, "use")}, last ${when(r.doctor.lastDays)}; listing ${listing} tokens every turn${r.doctor.tokens7d !== null ? `; ${r.doctor.tokens7d.toLocaleString("en-US")} tokens over 7 days` : ""}`);
      out.push(`    Rerunix: ${uses(r.rerunix.loads, "load")} in ${uses(r.rerunix.sessions, "session")}, last ${when(r.rerunix.lastDays)}${r.rerunix.loadTokens !== null ? `; a full load is about ${r.rerunix.loadTokens.toLocaleString("en-US")} tokens` : ""}`);
    }
    out.push("", "The listing is paid on every turn; a full load only when the skill runs. They measure different things, so they are shown, not compared.");
  }
  return out;
}

export type DoctorAnswer =
  | { state: "compared"; compare: DoctorCompare }
  | { state: "no-report"; unread: number; next: string };

/**
 * The newest skill doctor report under root, set against the sessions under root. The one entry point
 * the command line, the app and the MCP server share. skills: the scanned skills, for the full-load estimate.
 */
export function doctorFor(root: string, opts: { allFolders: boolean; skills: { name: string; file: string }[] }): DoctorAnswer {
  const from = opts.allFolders ? path.parse(root).root : root;
  const { reports, unread } = findDoctorReports(from);
  if (!reports.length) {
    const why = unread
      ? `Found ${unread === 1 ? "a skill doctor report" : `${unread} skill doctor reports`} in a shape Rerunix doesn't read, so nothing is compared.`
      : `No skill doctor report in the session logs ${opts.allFolders ? "on this machine" : "of this repo"}.`;
    return { state: "no-report", unread, next: `${why} Run /skill-doctor in Claude Code here, or: claude -p "/skill-doctor"` };
  }
  const loadTokens = new Map<string, number>();
  for (const s of opts.skills) {
    try {
      loadTokens.set(s.name, estimateTokens(loadedChars(fs.readFileSync(s.file, "utf8"), path.dirname(s.file))));
    } catch {
      // A file that can't be read gets no estimate.
    }
  }
  return { state: "compared", compare: compareWithDoctor(reports[0], readSessions({ root: from, all: true }), { allFolders: opts.allFolders, loadTokens }) };
}
