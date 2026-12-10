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

export interface EvalCase {
  /** The case folder name. */
  name: string;
  prompt: string;
  from: "description" | "person";
  /** loads: the skill should load. stays-out: the description rules this prompt out. */
  kind: "loads" | "stays-out";
}

/** Cases from the proven description tests, then the person's own prompts. */
export function casesFor(fromDescription: DescriptionTest[], prompts: string[]): EvalCase[] {
  const cases: EvalCase[] = [];
  for (const d of fromDescription.filter((x) => x.proof.state === "proven"))
    cases.push({ name: `${d.kind === "skill-loads" ? "loads" : "stays-out"}-${d.id}`, prompt: d.prompt, from: "description", kind: d.kind === "skill-loads" ? "loads" : "stays-out" });
  prompts.forEach((p, k) => cases.push({ name: `task-${k + 1}`, prompt: p, from: "person", kind: "loads" }));
  return cases;
}

const yaml = (front: Record<string, string | number | string[]>) =>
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
}

export const evalsDir = (skillId: string, root = repoRoot()) => path.join(root, ".rerunix", "evals", skillId.replace(/[^A-Za-z0-9._-]/g, "_"));

/** The command that runs the suite. Rerunix prints it and never runs it. The report stays on this machine. */
export function evalCommand(dir: string, runs: number, root = repoRoot()): string {
  const rel = path.relative(root, dir) || ".";
  return `claude plugin eval ${rel} --runs ${runs} --no-publish --json ${path.join(rel, "result.json")}`;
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
    fs.writeFileSync(path.join(caseDir, "prompt.md"), `---\n${yaml({ name: c.name, description: c.kind === "loads" ? `${plan.name} should load and its proven lines should hold.` : `The description rules this prompt out: ${plan.name} should not load.`, runs: plan.runs })}\n---\n${c.prompt}\n`);
    const graders: Grader[] =
      c.kind === "loads"
        ? plan.graders
        : [{ file: "00-skill-stays-out.md", front: { type: "tool_used", tool: "Skill", input_match: skillFiredPattern(plan.name), min: 0, max: 0, arm: "both" }, checks: `Claude did not load ${plan.name}.` }];
    for (const g of graders) fs.writeFileSync(path.join(caseDir, "graders", g.file), `---\n${yaml(g.front)}\n---\n${g.checks}\n`);
  }
  fs.writeFileSync(path.join(dir, "rerunix.json"), JSON.stringify({ format: 1, ...plan }, null, 2) + "\n");
  return dir;
}

/** How many runs the command starts: each case runs with the plugin and without it. */
export const runCount = (plan: Pick<ExportPlan, "cases" | "runs">) => plan.cases.length * plan.runs * 2;
