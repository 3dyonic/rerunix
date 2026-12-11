/**
 * Staged runs through Claude Code's plugin eval: Rerunix writes the suite, the person runs it, and Rerunix judges what
 * came back with the same judge as live turns.
 *
 * The suite is built only from what is proven: each case's prompt is a proven description test (the skill's own
 * trigger phrases and jobs) or a prompt the person gives; each grader is a proven line test that a plugin eval grader
 * can express exactly. A test no grader can express is listed, and judged by Rerunix when the runs come back.
 * Rerunix never runs the suite: that spends tokens, so the person runs the command it prints.
 */
import fs from "node:fs";
import path from "node:path";
import type { LineTest } from "./line-tests";
import type { DescriptionTest } from "./description-tests";
import { repoRoot } from "./paths";
import { judgeContext, judgeRun, type JudgeSkill, type RunCost, type RunVerdict } from "./judge";
import { readSessionFile } from "./sessions";

const escapeRe = (x: string) => x.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
/** A blank the skill leaves for Claude to fill, such as [name] or {topic}: any run of non-space characters fills it. */
const BLANK = /\\\[[^\]]*?\\\]|\\\{[^}]*?\\\}|<[^>]*>/g;
const commandPattern = (cmd: string) => escapeRe(cmd).replace(BLANK, "\\S+");

export interface Grader {
  /** The file name under graders/. */
  file: string;
  front: Record<string, string | number>;
  /** The line it comes from. Absent for the "skill fired" indicator. */
  lineId?: string;
  n?: number;
  checks: string;
}

export interface NotExported {
  n: number;
  checks: string;
  why: string;
}

/** The skill's own name as a Skill call names it, with or without a plugin prefix. */
export const skillFiredPattern = (name: string) => `"skill"\\s*:\\s*"(?:[\\w-]+:)?${escapeRe(name)}"`;

/**
 * Proven line tests as plugin eval graders. Only exact matches: a step is a Bash call whose command holds the named
 * command, and a banned text is a regex that must not be in Claude's last message. The rest is judged on import.
 */
export function gradersFor(tests: LineTest[], name: string): { graders: Grader[]; notExported: NotExported[] } {
  const graders: Grader[] = [{ file: "00-skill-fired.md", front: { type: "tool_used", tool: "Skill", input_match: skillFiredPattern(name) }, checks: `Claude loaded ${name}.` }];
  const notExported: NotExported[] = [];
  let i = 1;
  const id = () => String(i++).padStart(2, "0");
  for (const t of tests.filter((x) => x.proof.state === "proven" && !x.sharesWith)) {
    if (t.kind === "step-happened") {
      const cmds = t.targets.filter((x) => x.as === "command" || x.as === "script");
      if (cmds.length !== t.targets.length) {
        notExported.push({ n: t.n, checks: t.checks, why: "it names a tool, and a grader can't tell which use of the tool is this step." });
        continue;
      }
      const pattern = cmds.length === 1 ? commandPattern(cmds[0].name) : `(?:${cmds.map((c) => commandPattern(c.name)).join("|")})`;
      // arm: both, so the run without the skill is scored on the same step.
      graders.push({ file: `${id()}-line-${t.n}-step.md`, front: { type: "tool_used", tool: "Bash", input_match: pattern, arm: "both" }, lineId: t.lineId, n: t.n, checks: t.checks });
      continue;
    }
    if (t.kind === "never-written") {
      for (const b of t.targets) {
        const p = escapeRe(b.name);
        const pattern = b.as === "code" ? `(?<![\\w-])${p}(?![\\w-])` : `(?<![\\p{L}\\p{N}])${p}(?![\\p{L}\\p{N}])`;
        graders.push({ file: `${id()}-line-${t.n}-never.md`, front: { type: "regex", pattern, flags: "u", match: "not_contains", target: "last_message", arm: "both" }, lineId: t.lineId, n: t.n, checks: `${t.checks} (in Claude's last message; files Claude wrote are judged on import)` });
      }
      continue;
    }
    notExported.push({ n: t.n, checks: t.checks, why: "a plugin eval grader can't read the output the way this proven test does." });
  }
  return { graders, notExported };
}

/** Tools a case needs to be able to keep the skill's lines. Plugin eval runs in "don't ask" mode: anything else is refused. */
export interface CaseTools {
  /** For the case's allowed_tools. */
  allowed: string[];
  /** The ones the person must also grant on the command line (plugin eval calls them gated). */
  gated: string[];
  /** Files a step names that are not in the skill's folder. The eval runs in an empty folder, so they won't be there. */
  outside: { n: number; path: string }[];
}

const RUNNER: Record<string, string> = { ".py": "python3", ".sh": "bash", ".js": "node", ".mjs": "node", ".ts": "npx tsx" };
/** A command as a permission rule: up to the first blank, then any arguments. */
const ruleFor = (cmd: string) => {
  const cut = cmd.search(/\[|\{|</);
  return `Bash(${(cut === -1 ? cmd : cmd.slice(0, cut)).trim()}:*)`;
};

export function toolsFor(tests: LineTest[], skillDir: string): CaseTools {
  const bash = new Set<string>();
  const outside: CaseTools["outside"] = [];
  for (const t of tests.filter((x) => x.proof.state === "proven" && x.kind === "step-happened")) {
    for (const target of t.targets) {
      if (target.as === "script") {
        const runner = RUNNER[path.extname(target.name)];
        bash.add(`Bash(${runner ? `${runner} ` : "./"}${target.name}:*)`);
        if (!fs.existsSync(path.join(skillDir, target.name))) outside.push({ n: t.n, path: target.name });
      } else if (target.as === "command") {
        bash.add(ruleFor(target.name));
        for (const word of target.name.split(/\s+/))
          if (/^[\w.-]+\/[\w./-]+$/.test(word) && !fs.existsSync(path.join(skillDir, word))) outside.push({ n: t.n, path: word });
      }
    }
  }
  const gated = ["Write", "Edit", ...[...bash].sort()];
  return { allowed: ["Skill", "Read", "Glob", "Grep", ...gated], gated, outside };
}

export interface EvalCase {
  /** The case folder name. */
  name: string;
  prompt: string;
  from: "description" | "person";
  /** loads: the skill should load. stays-out: the description rules this prompt out. */
  kind: "loads" | "stays-out";
}

/** Cases from the proven description tests, then the person's own prompts: tasks for the skill, and tasks it should stay out of. */
export function casesFor(fromDescription: DescriptionTest[], prompts: string[], avoid: string[] = []): EvalCase[] {
  const cases: EvalCase[] = [];
  for (const d of fromDescription.filter((x) => x.proof.state === "proven"))
    cases.push({ name: `${d.kind === "skill-loads" ? "loads" : "stays-out"}-${d.id}`, prompt: d.prompt, from: "description", kind: d.kind === "skill-loads" ? "loads" : "stays-out" });
  prompts.forEach((p, k) => cases.push({ name: `task-${k + 1}`, prompt: p, from: "person", kind: "loads" }));
  avoid.forEach((p, k) => cases.push({ name: `stays-out-task-${k + 1}`, prompt: p, from: "person", kind: "stays-out" }));
  return cases;
}

const yaml = (front: Record<string, string | number | string[]>): string =>
  Object.entries(front)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.map((x) => JSON.stringify(x)).join(", ")}]` : typeof v === "number" ? v : JSON.stringify(v)}`)
    .join("\n");

export interface ExportPlan {
  skillId: string;
  name: string;
  skillHash: string;
  testPack: string;
  runs: number;
  cases: EvalCase[];
  graders: Grader[];
  notExported: NotExported[];
  tools: CaseTools;
  /** Files and folders, relative to the repo, that each run starts with. */
  files?: string[];
}

/** Each file under the paths given, relative to the repo. Skips .git, .rerunix and node_modules. */
export function filesUnder(paths: string[], root = repoRoot()): { rel: string; abs: string; exec: boolean }[] {
  const out: { rel: string; abs: string; exec: boolean }[] = [];
  const walk = (abs: string) => {
    const st = fs.statSync(abs);
    if (st.isDirectory()) {
      for (const e of fs.readdirSync(abs).sort()) if (![".git", ".rerunix", "node_modules"].includes(e)) walk(path.join(abs, e));
    } else if (st.isFile()) out.push({ rel: path.relative(root, abs).split(path.sep).join("/"), abs, exec: (st.mode & 0o111) !== 0 });
  };
  for (const p of paths) {
    const abs = path.resolve(root, p);
    if (path.relative(root, abs).startsWith("..")) throw new Error(`${p} is outside this repo.`);
    if (!fs.existsSync(abs)) throw new Error(`${p} is not here.`);
    walk(abs);
  }
  return out;
}

/** The most a staged folder may hold: the script carries every file inside itself. */
export const FILES_LIMIT = 1024 * 1024;

/**
 * A scaffold script that writes the files into the run's empty folder. The files are carried inside the script,
 * because plugin eval doesn't say where the script can find its case folder.
 */
export function scaffoldScript(files: { rel: string; abs: string; exec: boolean }[]): string {
  const total = files.reduce((n, f) => n + fs.statSync(f.abs).size, 0);
  if (total > FILES_LIMIT) throw new Error(`the files come to ${total} bytes, more than the ${FILES_LIMIT} a staged folder may hold.`);
  const lines = ["#!/usr/bin/env bash", "# Written by Rerunix: puts the files each run starts with into the run's empty folder.", "set -euo pipefail"];
  for (const f of files) {
    const dir = path.posix.dirname(f.rel);
    if (dir !== ".") lines.push(`mkdir -p '${dir.replace(/'/g, "'\\''")}'`);
    const q = `'${f.rel.replace(/'/g, "'\\''")}'`;
    lines.push(`base64 --decode > ${q} <<'RERUNIX_FILE'`, fs.readFileSync(f.abs).toString("base64").replace(/(.{76})/g, "$1\n").trim(), "RERUNIX_FILE");
    if (f.exec) lines.push(`chmod +x ${q}`);
  }
  return lines.join("\n") + "\n";
}

export const evalsDir = (skillId: string, root = repoRoot()) => path.join(root, ".rerunix", "evals", skillId.replace(/[^A-Za-z0-9._-]/g, "_"));

/** The command that runs the suite. Rerunix prints it and never runs it. The report stays on this machine. */
export function evalCommand(dir: string, runs: number, gated: string[], root = repoRoot(), scaffold = false): string {
  const rel = path.relative(root, dir) || ".";
  const grant = gated.length ? ` --allow-tools ${gated.map((g) => JSON.stringify(g)).join(" ")}` : "";
  return `claude plugin eval ${rel} --runs ${runs} --no-publish --keep-temp --trust-plugin${scaffold ? " --scaffold" : ""}${grant} --json ${path.join(rel, "result.json")}`;
}

/**
 * Writes the suite as a small plugin of its own in .rerunix/evals/<skill>/: a copy of the skill, so the runs judge
 * the version that was exported, and one case per prompt with the same graders. Replaces an earlier export.
 */
export function writeSuite(skillFile: string, plan: ExportPlan, root = repoRoot()): string {
  const dir = evalsDir(plan.skillId, root);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, ".claude-plugin"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, ".claude-plugin", "plugin.json"),
    JSON.stringify({ name: `rerunix-eval-${plan.name}`, version: "0.0.0", description: `The ${plan.name} skill, staged by Rerunix to judge it with and without the skill.` }, null, 2) + "\n",
  );
  fs.cpSync(path.dirname(skillFile), path.join(dir, "skills", plan.name), { recursive: true, filter: (src) => !src.split(path.sep).includes(".rerunix") });
  for (const c of plan.cases) {
    const caseDir = path.join(dir, "evals", c.name);
    fs.mkdirSync(path.join(caseDir, "graders"), { recursive: true });
    fs.writeFileSync(path.join(caseDir, "prompt.md"), `---\n${yaml({ name: c.name, description: c.kind === "loads" ? `${plan.name} should load and its proven lines should hold.` : `The description rules this prompt out: ${plan.name} should not load.`, runs: plan.runs, allowed_tools: plan.tools.allowed })}\n---\n${c.prompt}\n`);
    const graders: Grader[] =
      c.kind === "loads"
        ? plan.graders
        : [{ file: "00-skill-stays-out.md", front: { type: "tool_used", tool: "Skill", input_match: skillFiredPattern(plan.name), min: 0, max: 0, arm: "both" }, checks: `Claude did not load ${plan.name}.` }];
    for (const g of graders) fs.writeFileSync(path.join(caseDir, "graders", g.file), `---\n${yaml(g.front)}\n---\n${g.checks}\n`);
    if (plan.files?.length) {
      // prompt.md and graders/ stay as they are; case.yaml only names the script that puts the files in place.
      fs.writeFileSync(path.join(caseDir, "case.yaml"), `schema_version: "1.1"\nname: ${JSON.stringify(c.name)}\ncontext:\n  scaffold_script: fixture.sh\n`);
      fs.writeFileSync(path.join(caseDir, "fixture.sh"), scaffoldScript(filesUnder(plan.files, root)), { mode: 0o755 });
    }
  }
  fs.writeFileSync(path.join(dir, "rerunix.json"), JSON.stringify({ format: 1, ...plan }, null, 2) + "\n");
  return dir;
}

/** How many runs the command starts: each case runs with the plugin and without it. */
export const runCount = (plan: Pick<ExportPlan, "cases" | "runs">) => plan.cases.length * plan.runs * 2;

/* ---------- Import: the runs plugin eval made, through the judge ---------- */


/** The parts of plugin eval's result file that Rerunix reads. */
/**
 * The plugin eval this export was tested on: the Claude Code that ran it and its result format. Plugin eval is marked
 * experimental, so a newer Claude Code may change the format. Raise these only after a real run on the newer version.
 */
export const EVAL_TESTED = { claudeCode: "2.1.272", resultSchema: 1 } as const;

const versionParts = (v: string) => (v.match(/\d+/g) ?? []).slice(0, 3).map(Number);

/** True when version a is newer than b, part by part. A version with no number in it is never newer. */
export function newerVersion(a: string, b: string): boolean {
  const x = versionParts(a);
  const y = versionParts(b);
  if (!x.length) return false;
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/** What to say about the Claude Code version before an export is run. installed: the newest version this repo's logs show, or null when unknown. */
export function exportVersionNote(installed: string | null): string {
  if (!installed) return `Tested on Claude Code ${EVAL_TESTED.claudeCode}. Rerunix can't tell which version you have without reading your session logs. Check with: claude --version. Plugin eval is experimental, so a newer version may change it.`;
  if (newerVersion(installed, EVAL_TESTED.claudeCode))
    return `Warning: your Claude Code (${installed}, the newest in this repo's session logs) is newer than ${EVAL_TESTED.claudeCode}, the version this export was tested on. Plugin eval is experimental, so its format may have changed. Check the results before you trust them.`;
  return `Tested on Claude Code ${EVAL_TESTED.claudeCode}. Your newest session here ran ${installed}.`;
}

/** What to say about the version that ran, from the result file itself. Null when it matches what was tested. */
export function importVersionNote(claudeVersion: unknown, schemaVersion: unknown): string | null {
  const notes: string[] = [];
  if (typeof claudeVersion !== "string") notes.push("the result does not say which Claude Code ran it");
  else if (newerVersion(claudeVersion, EVAL_TESTED.claudeCode)) notes.push(`Claude Code ${claudeVersion} ran it, newer than ${EVAL_TESTED.claudeCode}, the version this import was tested on`);
  if (schemaVersion !== EVAL_TESTED.resultSchema) notes.push(`its result format is ${schemaVersion === undefined ? "not stated" : JSON.stringify(schemaVersion)}, not ${EVAL_TESTED.resultSchema}`);
  return notes.length ? `Warning: ${notes.join("; ")}. Plugin eval is experimental, so check the verdicts before you trust them.` : null;
}

interface EvalResult {
  schemaVersion?: unknown;
  claudeVersion?: unknown;
  suite?: { root?: string };
  cases?: {
    name: string;
    arms?: Partial<Record<"with" | "without", { startedAt?: string; tracePath?: string; costUsd?: number; error?: string; graders?: { name: string; passed: boolean }[] }[]>>;
  }[];
}

/** The run's own report of what it cost: the last "result" line of its trace. */
export function traceCost(trace: string): RunCost | null {
  let text: string;
  try {
    text = fs.readFileSync(trace, "utf8");
  } catch {
    return null;
  }
  for (const line of text.trim().split("\n").reverse()) {
    try {
      const r = JSON.parse(line);
      if (r?.type !== "result" || typeof r.total_cost_usd !== "number") continue;
      const u = r.usage ?? {};
      const n = (x: unknown) => (typeof x === "number" ? x : 0);
      return { usd: r.total_cost_usd, tokens: { input: n(u.input_tokens), cacheWrite: n(u.cache_creation_input_tokens), cacheRead: n(u.cache_read_input_tokens), output: n(u.output_tokens) } };
    } catch {
      /* not JSON: keep looking */
    }
  }
  return null;
}

export interface ImportResult {
  verdicts: RunVerdict[];
  /** Runs meant to keep the skill out: did it load? */
  staysOut: { case: string; side: "with" | "without"; loaded: boolean }[];
  /** Where plugin eval's own "skill fired" grader and the log disagree: the call was made, but the skill never loaded. */
  disagree: { case: string; side: "with" | "without"; run: number; why: string }[];
  notRead: { case: string; side: "with" | "without"; run: number; why: string }[];
  /** Set when the run's Claude Code or result format is not the one this import was tested on. */
  versionWarning?: string;
}

/**
 * Reads plugin eval's result file and judges each run's own trace with the skill's proven tests. A case that should
 * keep the skill out is not judged line by line: only whether the skill loaded. Read only, except what the caller saves.
 */
export function importResult(resultFile: string, skill: JudgeSkill, root = repoRoot()): ImportResult {
  const result = JSON.parse(fs.readFileSync(resultFile, "utf8")) as EvalResult;
  const suiteRoot = result.suite?.root ?? path.dirname(resultFile);
  let plan: Partial<ExportPlan> = {};
  try {
    plan = JSON.parse(fs.readFileSync(path.join(suiteRoot, "rerunix.json"), "utf8"));
  } catch {
    /* a suite Rerunix did not write: every case is judged as a "loads" case */
  }
  const ctx = judgeContext(skill, root);
  const warning = importVersionNote(result.claudeVersion, result.schemaVersion);
  const out: ImportResult = { verdicts: [], staysOut: [], disagree: [], notRead: [], ...(warning ? { versionWarning: warning } : {}) };
  for (const c of result.cases ?? []) {
    const kind = plan.cases?.find((x) => x.name === c.name)?.kind ?? "loads";
    for (const side of ["with", "without"] as const) {
      (c.arms?.[side] ?? []).forEach((r, i) => {
        const where = { case: c.name, side, run: i + 1 };
        const session = r.tracePath ? readSessionFile(r.tracePath) : null;
        if (!session) {
          // A run plugin eval refused never had a trace: say why it refused, not that the trace is gone.
          const why = r.error ? `Plugin eval did not run it: ${r.error.replace(/\s+/g, " ").trim()}` : "Its trace is gone. Run plugin eval with --keep-temp, and import before the temp folders are cleaned.";
          out.notRead.push({ ...where, why });
          return;
        }
        // Every trace of a suite has the same file name: the case, side, run and start time tell the runs apart.
        const run = { ...session, id: `${c.name}/${side}/${i + 1}/${r.startedAt ?? session.startedAt}` };
        const v = judgeRun(ctx, { session: run, source: "staged", side, case: c.name });
        if (kind === "stays-out") {
          out.staysOut.push({ case: c.name, side, loaded: v.loaded });
          return;
        }
        const cost = traceCost(r.tracePath!);
        out.verdicts.push(cost ? { ...v, cost } : v);
        const fired = r.graders?.find((g) => g.name === "00-skill-fired");
        if (fired?.passed && !v.loaded) out.disagree.push({ ...where, why: "plugin eval counted the Skill call, but the call was refused or failed, so the skill never loaded" });
      });
    }
  }
  return out;
}
