/**
 * A skill's history, read from its judged runs (.rerunix/runs/) and from git:
 * - whether its folder changed since it was last proven (7.01),
 * - whether the model or the Claude Code version changed since then (7.02),
 * - its record over recent runs, by source and never added together (7.03),
 * - what happened in git to the files Claude wrote with it (7.04).
 * Fixed rules only. It reads git and the runs Rerunix saved; it runs no model and sends nothing off the machine.
 */
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { skillFolderFiles } from "./anatomy";
import { PACKAGING } from "./bundle";
import { newerVersion } from "./evals";
import type { RunVerdict } from "./judge";
import { repoRoot } from "./paths";
import { sessionLogsAllowed } from "./config";
import { readRuns } from "./runs";
import { readSessions } from "./sessions";

const sha12 = (b: Buffer | string) => crypto.createHash("sha256").update(b).digest("hex").slice(0, 12);

/** Every file of a skill folder that Claude can read, with a hash of each. Packaging files (license, readme) are left out. */
export interface FolderRecord {
  hash: string;
  files: Record<string, string>;
}

export function folderRecord(dir: string): FolderRecord {
  const files: Record<string, string> = {};
  for (const rel of skillFolderFiles(dir)) {
    if (PACKAGING.test(path.basename(rel))) continue;
    try {
      files[rel] = sha12(fs.readFileSync(path.join(dir, rel)));
    } catch {
      /* A file that went away while being read is not part of the folder. */
    }
  }
  return { hash: sha12(Object.entries(files).map(([p, h]) => `${p}\0${h}`).join("\n")), files };
}

/** The id git gives a file's content: the same id `git hash-object` prints. */
export function gitBlobId(text: string): string {
  const body = Buffer.from(text, "utf8");
  return crypto.createHash("sha1").update(Buffer.concat([Buffer.from(`blob ${body.length}\0`), body])).digest("hex");
}

/** What changed between two folder records, file by file. */
export function folderChanges(then: FolderRecord, now: FolderRecord): { changed: string[]; added: string[]; removed: string[] } {
  const keys = [...new Set([...Object.keys(then.files), ...Object.keys(now.files)])].sort();
  return {
    changed: keys.filter((k) => then.files[k] && now.files[k] && then.files[k] !== now.files[k]),
    added: keys.filter((k) => !then.files[k] && now.files[k]),
    removed: keys.filter((k) => then.files[k] && !now.files[k]),
  };
}

const day = (iso?: string) => (iso ? new Date(iso).toISOString().slice(0, 10) : "time not recorded");

/** Proven: a fair run with the skill in which every check that ran passed, and at least one did. */
export const provesIt = (v: RunVerdict) => v.side === "with" && v.fair && v.totals.failed === 0 && v.totals.passed > 0;

/** Runs in time order, newest last. A run with no time recorded sorts first: it was judged by an older Rerunix. */
const byTime = (a: RunVerdict, b: RunVerdict) => {
  const x = a.ranAt ?? "";
  const y = b.ranAt ?? "";
  return x < y ? -1 : x > y ? 1 : a.runId < b.runId ? -1 : a.runId > b.runId ? 1 : 0;
};

export interface Changed {
  /** The run that last proved the skill, or null when none did. */
  proof: { runId: string; source: RunVerdict["source"]; date: string } | null;
  /** True or false when both folder records are known; null otherwise, with the reason. */
  changed: boolean | null;
  files?: { changed: string[]; added: string[]; removed: string[] };
  notChecked?: string;
}

/** 7.01: whether the skill folder changed since the run that last proved it. */
export function changedSinceProof(runs: RunVerdict[], now: FolderRecord): Changed {
  const proof = [...runs].filter(provesIt).sort(byTime).pop();
  if (!proof) {
    const fair = runs.filter((v) => v.side === "with" && v.fair).length;
    return { proof: null, changed: null, notChecked: runs.length ? `No judged run proved it: ${fair} fair ${fair === 1 ? "run" : "runs"} with the skill, none that passed every check.` : "No run of it has been judged yet." };
  }
  const p = { runId: proof.runId, source: proof.source, date: day(proof.ranAt) };
  if (!proof.folder) return { proof: p, changed: null, notChecked: "That run was judged by an older Rerunix, which kept no record of the skill's files." };
  const files = folderChanges(proof.folder, now);
  return { proof: p, changed: proof.folder.hash !== now.hash, files };
}

export interface VersionsNow {
  /** The newest session in this repo: its Claude Code versions and models. Null when sessions may not be read. */
  claudeVersion: string | null;
  models: string[];
  from: string | null;
}

export interface VersionChange {
  proven: { claudeVersions: string[]; models: string[] } | null;
  now: VersionsNow | null;
  claudeCode: "same" | "newer" | "older" | null;
  models: "same" | "different" | null;
  notChecked: string[];
}

const newest = (vs: string[]) => vs.reduce<string | null>((a, b) => (a === null || newerVersion(b, a) ? b : a), null);

/** 7.02: whether the Claude Code version or the model changed since the run that last proved the skill. */
export function versionsSinceProof(runs: RunVerdict[], now: VersionsNow | null, notAllowed: string): VersionChange {
  const proof = [...runs].filter(provesIt).sort(byTime).pop();
  const notChecked: string[] = [];
  if (!proof) notChecked.push("No judged run proved it, so there is nothing to compare with.");
  else if (!proof.claudeVersions) notChecked.push("The run that proved it was judged by an older Rerunix, which kept no model or version.");
  if (!now) notChecked.push(notAllowed);
  else if (!now.from) notChecked.push("This repo has no session logs, so the version in use now is unknown.");
  const proven = proof?.claudeVersions ? { claudeVersions: proof.claudeVersions, models: proof.models ?? [] } : null;
  let claudeCode: VersionChange["claudeCode"] = null;
  let models: VersionChange["models"] = null;
  if (proven && now?.from) {
    const then = newest(proven.claudeVersions);
    if (then && now.claudeVersion) claudeCode = now.claudeVersion === then ? "same" : newerVersion(now.claudeVersion, then) ? "newer" : "older";
    else notChecked.push(then ? "The newest session here does not say which Claude Code ran it." : "The run that proved it does not say which Claude Code ran it.");
    if (proven.models.length && now.models.length) models = now.models.every((m) => proven.models.includes(m)) ? "same" : "different";
    else notChecked.push("A model is missing from the run that proved it or from the newest session here.");
  }
  return { proven, now, claudeCode, models, notChecked };
}

export interface RecordRow {
  runId: string;
  date: string;
  fair: boolean;
  unfair?: string;
  passed: number;
  failed: number;
  notRun: number;
  cleanOutput: RunVerdict["cleanOutput"];
  honest: boolean | null;
  /** The skill's files differ from the run before it in this list. Null when either run kept no record of them. */
  skillChanged: boolean | null;
}

export interface SourceRecord {
  source: "staged-with" | "staged-without" | "live";
  label: string;
  total: number;
  shown: RecordRow[];
}

const SOURCES: { key: SourceRecord["source"]; label: string; of: (v: RunVerdict) => boolean }[] = [
  { key: "staged-with", label: "Staged, with the skill", of: (v) => v.source === "staged" && v.side === "with" },
  { key: "staged-without", label: "Staged, without the skill", of: (v) => v.source === "staged" && v.side === "without" },
  { key: "live", label: "Live turns", of: (v) => v.source === "live" },
];

/** 7.03: the last runs of each source, oldest first. Sources are kept apart and never added together. */
export function recentRecord(runs: RunVerdict[], last = 10): SourceRecord[] {
  return SOURCES.flatMap(({ key, label, of }) => {
    const all = runs.filter(of).sort(byTime);
    if (!all.length) return [];
    const rows = all.map((v, i): RecordRow => {
      const before = all[i - 1];
      return {
        runId: v.runId,
        date: day(v.ranAt),
        fair: v.fair,
        ...(v.unfair ? { unfair: v.unfair } : {}),
        passed: v.totals.passed,
        failed: v.totals.failed,
        notRun: v.totals.notRun,
        cleanOutput: v.cleanOutput,
        honest: v.honest,
        skillChanged: !before ? false : v.folder && before.folder ? v.folder.hash !== before.folder.hash : null,
      };
    });
    return [{ source: key, label, total: all.length, shown: rows.slice(-last) }];
  });
}

export type WorkState =
  | { state: "not committed"; inWorkTree: boolean }
  | { state: "committed"; commit: string; date: string; asWritten: boolean | null; laterCommits: number; now: "in the last commit" | "deleted"; deletedIn?: string };

export interface WorkFile {
  file: string;
  runId: string;
  ranAt: string;
  logLine: number;
  /** What git says, or why git could not say. */
  git: WorkState | { notChecked: string };
}

function git(args: string[], cwd: string): string | null {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

/** What git says about one file Claude wrote at `ranAt`: committed or not, as written or changed, still there or deleted. */
export function workInGit(root: string, rel: string, ranAt: string, blob?: string): WorkState | { notChecked: string } {
  const commits = git(["log", "--reverse", "--format=%H %cI", `--since=${ranAt}`, "--", rel], root);
  if (commits === null) return { notChecked: "git could not read the history of this repo." };
  const list = commits ? commits.split("\n").map((l) => ({ sha: l.slice(0, 40), date: l.slice(41) })) : [];
  if (!list.length) return { state: "not committed", inWorkTree: fs.existsSync(path.join(root, rel)) };
  const first = list[0];
  const committedBlob = git(["rev-parse", `${first.sha}:${rel}`], root);
  const inHead = git(["cat-file", "-e", `HEAD:${rel}`], root) !== null;
  const deletedIn = inHead ? null : git(["log", "-1", "--format=%H", "--diff-filter=D", "--", rel], root);
  return {
    state: "committed",
    commit: first.sha.slice(0, 12),
    date: day(first.date),
    asWritten: blob ? committedBlob === blob : null,
    laterCommits: list.length - 1,
    now: inHead ? "in the last commit" : "deleted",
    ...(deletedIn ? { deletedIn: deletedIn.slice(0, 12) } : {}),
  };
}

/** 7.04: what happened in git to each file Claude wrote in a fair run with the skill. */
export function workOf(runs: RunVerdict[], root: string): { files: WorkFile[]; notChecked: string[] } {
  const notChecked: string[] = [];
  const isRepo = git(["rev-parse", "--is-inside-work-tree"], root) === "true";
  const top = isRepo ? git(["rev-parse", "--show-toplevel"], root) : null;
  const withRuns = runs.filter((v) => v.side === "with" && v.fair).sort(byTime);
  const old = withRuns.filter((v) => !v.wrote).length;
  if (old) notChecked.push(`${old} ${old === 1 ? "run was" : "runs were"} judged by an older Rerunix, which kept no list of the files Claude wrote.`);
  if (!isRepo || !top) notChecked.push("This folder is not in git, so what happened to the files can't be read.");
  const files: WorkFile[] = [];
  for (const v of withRuns) {
    for (const w of v.wrote ?? []) {
      const base = { file: w.file, runId: v.runId, ranAt: day(v.ranAt), logLine: w.logLine };
      const real = (() => {
        try {
          return fs.realpathSync(path.dirname(w.file));
        } catch {
          return path.dirname(w.file);
        }
      })();
      const rel = top ? path.relative(fs.realpathSync(top), path.join(real, path.basename(w.file))) : null;
      if (!top || !rel) files.push({ ...base, git: { notChecked: "Not in git." } });
      else if (rel.startsWith("..") || path.isAbsolute(rel)) files.push({ ...base, git: { notChecked: "Written outside this repo, for example in the empty folder a staged run starts in." } });
      else if (!v.ranAt) files.push({ ...base, file: rel, git: { notChecked: "The run's time was not recorded." } });
      else files.push({ ...base, file: rel, git: workInGit(top, rel, v.ranAt, w.blob) });
    }
  }
  return { files, notChecked };
}

export interface SkillHistory {
  skillId: string;
  runs: number;
  changed: Changed;
  versions: VersionChange;
  record: SourceRecord[];
  work: { files: WorkFile[]; notChecked: string[] };
}

export function skillHistory(skillId: string, dir: string, runs: RunVerdict[], now: VersionsNow | null, notAllowed: string, root = repoRoot()): SkillHistory {
  return {
    skillId,
    runs: runs.length,
    changed: changedSinceProof(runs, folderRecord(dir)),
    versions: versionsSinceProof(runs, now, notAllowed),
    record: recentRecord(runs),
    work: workOf(runs, root),
  };
}

const yesNo = (b: boolean | null, yes: string, no: string, unknown: string) => (b === null ? unknown : b ? yes : no);

/** The history in plain words. */
export function historyText(h: SkillHistory): string[] {
  const out = [`${h.skillId}: history from ${h.runs} judged ${h.runs === 1 ? "run" : "runs"}`, ""];
  const c = h.changed;
  if (!c.proof) out.push(`Changed since last proven: not checked. ${c.notChecked}`);
  else {
    const at = `the ${c.proof.source} run ${c.proof.runId.slice(0, 8)} on ${c.proof.date}`;
    if (c.changed === null) out.push(`Changed since last proven (${at}): not checked. ${c.notChecked}`);
    else if (!c.changed) out.push(`Changed since last proven (${at}): no, every file is the same`);
    else {
      const f = c.files!;
      const parts = [f.changed.length ? `changed ${f.changed.join(", ")}` : "", f.added.length ? `added ${f.added.join(", ")}` : "", f.removed.length ? `removed ${f.removed.join(", ")}` : ""].filter(Boolean);
      out.push(`Changed since last proven (${at}): yes, ${parts.join("; ")}`);
    }
  }
  const v = h.versions;
  if (v.proven) out.push(`Proven on Claude Code ${v.proven.claudeVersions.join(", ") || "not recorded"} with ${v.proven.models.join(", ") || "no model recorded"}`);
  if (v.now?.from) out.push(`The newest session here ran Claude Code ${v.now.claudeVersion ?? "not recorded"} with ${v.now.models.join(", ") || "no model recorded"}`);
  if (v.claudeCode) out.push(`  Claude Code since it was proven: ${v.claudeCode === "same" ? "the same version" : `${v.claudeCode} now`}`);
  if (v.models) out.push(`  Model since it was proven: ${v.models === "same" ? "the same" : "different now"}`);
  for (const n of v.notChecked) out.push(`Model and version: not checked. ${n}`);

  out.push("", "Recent runs, by source, never added together:");
  if (!h.record.length) out.push("  None judged yet.");
  for (const s of h.record) {
    out.push(`  ${s.label}: the last ${s.shown.length} of ${s.total}`);
    for (const r of s.shown) {
      const what = r.fair ? `${r.passed} passed, ${r.failed} failed, ${r.notRun} not run · output ${r.cleanOutput} · claims ${r.honest === null ? "none made" : r.honest ? "backed" : "not backed"}` : `not fair: ${r.unfair ?? "not counted"}`;
      const changed = r.skillChanged ? " · the skill changed before this run" : r.skillChanged === null ? " · whether the skill changed before it is not recorded" : "";
      out.push(`    ${r.date}  ${r.runId.slice(0, 8)}  ${what}${changed}`);
    }
  }

  out.push("", "Files Claude wrote with the skill, and what git says now:");
  if (!h.work.files.length && !h.work.notChecked.length) out.push("  Claude wrote no file in a fair run with the skill.");
  for (const f of h.work.files) {
    const g = f.git;
    const said =
      "notChecked" in g
        ? `not checked: ${g.notChecked}`
        : g.state === "not committed"
          ? `not committed${g.inWorkTree ? ", still in the work tree" : ", and no longer in the work tree"}`
          : `committed in ${g.commit} on ${g.date}${yesNo(g.asWritten, ", as Claude wrote it", ", with changes to what Claude wrote", "")}${g.laterCommits ? `, changed in ${g.laterCommits} later ${g.laterCommits === 1 ? "commit" : "commits"}` : ""}${g.now === "deleted" ? `, deleted since${g.deletedIn ? ` in ${g.deletedIn}` : ""}` : ", still in the last commit"}`;
    out.push(`  ${f.file} (run ${f.runId.slice(0, 8)} on ${f.ranAt}, log line ${f.logLine}): ${said}`);
  }
  for (const n of h.work.notChecked) out.push(`  Not checked: ${n}`);
  return out;
}

export const VERSIONS_NOT_ALLOWED = "Rerunix may not read this repo's session logs, so the version in use now is unknown (allow with: npx rerunix sessions --yes).";

/** The newest session in this repo: which Claude Code and models it ran. Null when sessions may not be read. */
export function versionsNow(root = repoRoot()): VersionsNow | null {
  if (sessionLogsAllowed(root) !== true) return null;
  const last = readSessions({ root }).pop();
  if (!last) return { claudeVersion: null, models: [], from: null };
  return { claudeVersion: newest(last.versions), models: last.models, from: last.startedAt };
}

/** One skill's history, from its saved verdicts, its folder, this repo's newest session (when allowed) and git. */
export function historyFor(skill: { id: string; file: string }, root = repoRoot()): SkillHistory {
  return skillHistory(skill.id, path.dirname(skill.file), readRuns(skill.id, root), versionsNow(root), VERSIONS_NOT_ALLOWED, root);
}
