import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { repoRoot } from "./paths";
import { anatomyOfFile } from "./anatomy";
import { loadTestPack, makeTests } from "./line-tests";
import { filesUnder, toolsFor } from "./evals";
import { judgeContext, judgeRun, type JudgeSkill, type RunCost, type RunSide, type RunVerdict } from "./judge";
import { readRuns, saveRuns } from "./runs";
import { readSessionFile, sessionsDir } from "./sessions";

/**
 * Staged runs started from the app, only after the person presses Run and confirms the estimate.
 * Each run gets its own empty folder: with the skill, the skill is copied in; without it, it is not. The files the
 * skill's steps name outside its folder are copied into both. Claude Code runs there with claude -p, on the
 * person's own account, and each run is judged from its own log with the same judge as every other run.
 */

export const MAX_RUNS = 3;

export interface StagePlan {
  skillId: string;
  name: string;
  prompt: string;
  /** Runs on each side: the same number with the skill and without it. */
  runs: number;
  total: number;
  /** The tools each run may use. Claude Code refuses any other. */
  allowed: string[];
  /** Files the skill's steps name outside its folder, found in the repo and copied into every run. */
  files: string[];
  /** Files a step names that are not in the repo: that step can't work in a run. */
  missing: { n: number; path: string }[];
  /** From earlier staged runs that reported their cost. None before the first. */
  perRun: { usd: number; tokens: number; from: number } | null;
}

/** The same prompt is the same case, so its runs are compared with each other. */
export const caseOf = (prompt: string) => `task-${crypto.createHash("sha256").update(prompt.trim()).digest("hex").slice(0, 8)}`;

export function stagePlan(skill: JudgeSkill, prompt: string, runs: number, root = repoRoot()): StagePlan {
  const anatomy = anatomyOfFile(skill.id, skill.file);
  const load = loadTestPack(skill.id, anatomy.skillHash, root);
  const tests = (load.ok ? load.pack : makeTests(anatomy, skill.name)).tests;
  const tools = toolsFor(tests, path.dirname(skill.file));
  const found = tools.outside.filter((o) => fs.existsSync(path.join(root, o.path)));
  const paid = readRuns(skill.id, root).filter((v) => v.source === "staged" && v.cost);
  const perRun = paid.length
    ? {
        usd: Math.round((paid.reduce((s, v) => s + v.cost!.usd, 0) / paid.length) * 100) / 100,
        tokens: Math.round(paid.reduce((s, v) => s + Object.values(v.cost!.tokens).reduce((a, b) => a + b, 0), 0) / paid.length),
        from: paid.length,
      }
    : null;
  return {
    skillId: skill.id,
    name: skill.name,
    prompt: prompt.trim(),
    runs,
    total: runs * 2,
    allowed: tools.allowed,
    files: [...new Set(found.map((o) => o.path))],
    missing: tools.outside.filter((o) => !found.includes(o)),
    perRun,
  };
}

/** The task to offer first: the one last run here, else the first proven request from the description. */
export function firstPrompt(skill: JudgeSkill, root = repoRoot()): string {
  let names: string[] = [];
  try {
    names = fs.readdirSync(stageDir(root)).filter((f) => f.endsWith(".json")).sort().reverse();
  } catch {
    /* none run yet */
  }
  for (const f of names) {
    const j = readStage(f.slice(0, -5), root);
    if (j?.skillId === skill.id) return j.prompt;
  }
  const anatomy = anatomyOfFile(skill.id, skill.file);
  const load = loadTestPack(skill.id, anatomy.skillHash, root);
  const pack = load.ok ? load.pack : makeTests(anatomy, skill.name);
  return pack.fromDescription.find((d) => d.kind === "skill-loads" && d.proof.state === "proven")?.prompt ?? "";
}

export interface StageRun {
  side: RunSide;
  k: number;
  state: "waiting" | "running" | "judged" | "failed";
  why?: string;
  /** Judged: whether the run counts (the skill loaded with it, and never loaded without it). */
  fair?: boolean;
  /** Judged and not fair: why, from the run's own log. */
  unfair?: string;
  usd?: number;
  /** Every token the run used: input, cache writes, cache reads and output. */
  tokens?: number;
}

export interface StageJob {
  id: string;
  skillId: string;
  prompt: string;
  case: string;
  startedAt: string;
  finishedAt?: string;
  runs: StageRun[];
}

const stageDir = (root: string) => path.join(root, ".rerunix", "stage");
const jobFile = (root: string, id: string) => path.join(stageDir(root), `${id.replace(/[^A-Za-z0-9_-]/g, "_")}.json`);

export function readStage(id: string, root = repoRoot()): StageJob | null {
  try {
    return JSON.parse(fs.readFileSync(jobFile(root, id), "utf8")) as StageJob;
  } catch {
    return null;
  }
}

/** The newest job of a skill that has not finished, if any: only one runs at a time. */
export function runningStage(skillId: string, root = repoRoot()): StageJob | null {
  let names: string[] = [];
  try {
    names = fs.readdirSync(stageDir(root)).filter((f) => f.endsWith(".json"));
  } catch {
    return null;
  }
  return (
    names
      .map((f) => readStage(f.slice(0, -5), root))
      .filter((j): j is StageJob => !!j && j.skillId === skillId && !j.finishedAt)
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))[0] ?? null
  );
}

/** What claude -p printed: its session and what the run cost. */
export interface ClaudeResult {
  sessionId: string;
  cost: RunCost | null;
}

export type Runner = (cwd: string, prompt: string, allowed: string[], side: RunSide) => Promise<ClaudeResult>;

/**
 * The claude -p arguments for one run. Without the skill, safe mode leaves out CLAUDE.md, every skill, plugin,
 * hook and MCP server, and the Skill tool is blocked, so nothing of the skill can reach the run.
 */
export function claudeArgs(prompt: string, allowed: string[], side: RunSide): string[] {
  const base = ["-p", prompt, "--output-format", "json"];
  if (side === "with") return [...base, "--allowedTools", ...allowed];
  return [...base, "--safe-mode", "--disallowedTools", "Skill", "--allowedTools", ...allowed.filter((t) => t !== "Skill")];
}

const LIMIT_MS = 15 * 60 * 1000;

/** Runs Claude Code once, headless, in the folder given. */
export const runClaude: Runner = (cwd, prompt, allowed, side) =>
  new Promise((resolve, reject) => {
    const child = spawn("claude", claudeArgs(prompt, allowed, side), { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), LIMIT_MS);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error((e as NodeJS.ErrnoException).code === "ENOENT" ? "Claude Code (claude) is not on this machine's PATH." : e.message));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const r = parseResult(out);
      if (r) return resolve(r);
      reject(new Error(code === null ? "The run took longer than 15 minutes and was stopped." : `Claude Code ended without a result: ${(err || out).trim().slice(0, 300) || `exit code ${code}`}`));
    });
  });

export function parseResult(stdout: string): ClaudeResult | null {
  for (const line of stdout.trim().split("\n").reverse()) {
    try {
      const r = JSON.parse(line);
      if (typeof r?.session_id !== "string") continue;
      const u = r.usage ?? {};
      const n = (x: unknown) => (typeof x === "number" ? x : 0);
      const cost = typeof r.total_cost_usd === "number" ? { usd: r.total_cost_usd, tokens: { input: n(u.input_tokens), cacheWrite: n(u.cache_creation_input_tokens), cacheRead: n(u.cache_read_input_tokens), output: n(u.output_tokens) } } : null;
      return { sessionId: r.session_id, cost };
    } catch {
      /* not JSON: keep looking */
    }
  }
  return null;
}

/** The log Claude Code wrote for a session, wherever its project folder is. */
export function logOf(sessionId: string, dir = sessionsDir()): string | null {
  let folders: string[] = [];
  try {
    folders = fs.readdirSync(dir);
  } catch {
    return null;
  }
  for (const f of folders) {
    const file = path.join(dir, f, `${sessionId}.jsonl`);
    if (fs.existsSync(file)) return file;
  }
  return null;
}

/** An empty folder for one run: the skill copied in for "with", and the files its steps need for both. */
export function workspaceFor(side: RunSide, skill: JudgeSkill, files: string[], root: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `rerunix-${side}-`));
  if (side === "with") {
    const from = path.dirname(skill.file);
    fs.cpSync(from, path.join(dir, ".claude", "skills", path.basename(from)), { recursive: true });
  }
  for (const f of filesUnder(files, root)) {
    const to = path.join(dir, f.rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(f.abs, to);
    if (f.exec) fs.chmodSync(to, 0o755);
  }
  return dir;
}

/**
 * Starts the runs and returns at once; the job file says how far it got. Two runs at a time, with and without
 * the skill side by side. Each run is judged and kept as soon as it ends, and its folder removed.
 */
export function startStage(plan: StagePlan, skill: JudgeSkill, root = repoRoot(), run: Runner = runClaude): { job: StageJob; done: Promise<StageJob> } {
  const job: StageJob = {
    id: `${new Date().toISOString().replace(/[:.]/g, "-")}-${crypto.randomBytes(3).toString("hex")}`,
    skillId: plan.skillId,
    prompt: plan.prompt,
    case: caseOf(plan.prompt),
    startedAt: new Date().toISOString(),
    runs: Array.from({ length: plan.runs }, (_, i) => (["with", "without"] as const).map((side) => ({ side, k: i + 1, state: "waiting" as const }))).flat(),
  };
  fs.mkdirSync(stageDir(root), { recursive: true });
  const save = () => fs.writeFileSync(jobFile(root, job.id), JSON.stringify(job, null, 2) + "\n");
  save();
  const ctx = judgeContext(skill, root);
  const one = async (r: StageRun) => {
    r.state = "running";
    save();
    let dir = "";
    try {
      dir = workspaceFor(r.side, skill, plan.files, root);
      const res = await run(dir, plan.prompt, plan.allowed, r.side);
      if (res.cost) {
        r.usd = res.cost.usd;
        r.tokens = Object.values(res.cost.tokens).reduce((a, b) => a + b, 0);
      }
      const log = logOf(res.sessionId);
      const session = log ? readSessionFile(log) : null;
      if (!session) throw new Error("Claude Code finished, but its session log could not be found or read.");
      const v: RunVerdict = judgeRun(ctx, { session, source: "staged", side: r.side, case: job.case });
      saveRuns(skill.id, [res.cost ? { ...v, cost: res.cost } : v], root);
      r.state = "judged";
      r.fair = v.fair;
      if (v.unfair && !v.fair) r.unfair = v.unfair;
    } catch (e) {
      r.state = "failed";
      r.why = e instanceof Error ? e.message : String(e);
    } finally {
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
      save();
    }
  };
  const queue = [...job.runs];
  const worker = async () => {
    for (let r = queue.shift(); r; r = queue.shift()) await one(r);
  };
  const done = Promise.all([worker(), worker()]).then(() => {
    job.finishedAt = new Date().toISOString();
    save();
    return job;
  });
  return { job, done };
}
