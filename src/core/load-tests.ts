/**
 * Load tests: does Claude load the skill when a person sends its own trigger phrase or job?
 *
 * Rerunix never starts Claude and never spends tokens. It prints one command per test, with a session id
 * of its own. The person runs the commands. Rerunix then finds each session by that id in the session logs
 * and reads which skill Claude loaded on the first turn. It never reads what the person typed: the id, not
 * the words, ties a run to its test.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { loadResult, stayOutResult, type DescriptionTest } from "./description-tests";
import { ensureRerunixDir, rerunixDir } from "./paths";
import type { SessionRead } from "./sessions";

export const LoadRun = z.object({
  /** The session id the command sets, so the run can be found in the logs. */
  sessionId: z.string().uuid(),
  skillId: z.string(),
  /** The name Claude loads the skill by. */
  skillName: z.string(),
  testId: z.string(),
  prompt: z.string(),
  printedAt: z.string(),
  /** How many turns the command lets Claude take. Runs saved before this field were one turn. */
  turns: z.number().int().positive().default(1),
  /** skill-loads: Claude should load the skill. skill-stays-out: the description rules these words out. */
  kind: z.enum(["skill-loads", "skill-stays-out"]).default("skill-loads"),
});
export type LoadRun = z.infer<typeof LoadRun>;

/**
 * Turns each run may take. Claude often looks around before it picks a skill, and a load before the person's
 * next message still counts, so one turn is too short to show whether Claude picks the skill.
 */
export const LOAD_TURNS = 2;

export type LoadGrade =
  | { run: LoadRun; state: "not-run" }
  | { run: LoadRun; state: "no-reply" }
  | { run: LoadRun; state: "loaded"; proof: string }
  | { run: LoadRun; state: "not-loaded"; why: string }
  | { run: LoadRun; state: "stayed-out"; proof: string }
  | { run: LoadRun; state: "loaded-anyway"; why: string };

const runsFile = (root: string) => path.join(rerunixDir(root), "load-runs.json");

export function readLoadRuns(root: string): LoadRun[] {
  try {
    return z.array(LoadRun).parse(JSON.parse(fs.readFileSync(runsFile(root), "utf8")));
  } catch {
    return [];
  }
}

/** Plans one run per proven test and keeps the list in .rerunix/load-runs.json. A test already planned keeps its run. */
export function planLoadRuns(root: string, skills: { id: string; name: string; tests: DescriptionTest[] }[], now = new Date()): LoadRun[] {
  const all = readLoadRuns(root);
  const planned: LoadRun[] = [];
  for (const s of skills) {
    for (const t of s.tests.filter((x) => x.proof.state === "proven")) {
      const had = all.find((r) => r.skillId === s.id && r.testId === t.id && r.prompt === t.prompt && r.turns === LOAD_TURNS);
      if (had) {
        planned.push(had);
        continue;
      }
      const run: LoadRun = { sessionId: crypto.randomUUID(), skillId: s.id, skillName: s.name, testId: t.id, prompt: t.prompt, printedAt: now.toISOString(), turns: LOAD_TURNS, kind: t.kind };
      all.push(run);
      planned.push(run);
    }
  }
  ensureRerunixDir(root);
  fs.writeFileSync(runsFile(root), JSON.stringify(all, null, 2) + "\n");
  return planned;
}

/** Single quotes for a shell: the words go through as they are. */
const quoted = (x: string) => `'${x.replace(/'/g, `'\\''`)}'`;

/**
 * The command for one run. Plan mode lets Claude make no edits and run nothing that changes a file. The turn cap
 * keeps each run short.
 */
export function loadCommand(run: LoadRun): string {
  return `claude -p --session-id ${run.sessionId} --permission-mode plan --max-turns ${run.turns} ${quoted(run.prompt)}`;
}

/** Grades each run from the session with its id. A run with no session yet is "not run". */
export function gradeLoadRuns(runs: LoadRun[], sessions: SessionRead[]): LoadGrade[] {
  return runs.map((run) => {
    const s = sessions.find((x) => x.id === run.sessionId);
    if (!s) return { run, state: "not-run" };
    if (!s.replies && !s.events.some((e) => e.type === "skill-loaded")) return { run, state: "no-reply" };
    if (run.kind === "skill-stays-out") {
      const r = stayOutResult(run.skillName, s.events);
      return r.pass ? { run, state: "stayed-out", proof: r.proof! } : { run, state: "loaded-anyway", why: r.why! };
    }
    const r = loadResult(run.skillName, s.events);
    return r.pass ? { run, state: "loaded", proof: r.proof! } : { run, state: "not-loaded", why: r.why! };
  });
}

/** What `rerunix load-tests --grade` prints. Every count says out of how many. */
export function loadGradeText(grades: LoadGrade[]): string {
  if (!grades.length) return "No load tests planned yet. Run: npx rerunix load-tests <skill>";
  const ran = grades.filter((g) => g.state !== "not-run" && g.state !== "no-reply");
  const loads = ran.filter((g) => g.run.kind === "skill-loads");
  const stays = ran.filter((g) => g.run.kind === "skill-stays-out");
  const head = [`Load tests: ${ran.length} of ${grades.length} run.`];
  if (loads.length || !stays.length) head.push(`Claude loaded the skill in ${loads.filter((g) => g.state === "loaded").length} of ${loads.length}.`);
  if (stays.length) head.push(`It left the skill alone in ${stays.filter((g) => g.state === "stayed-out").length} of ${stays.length} the description rules out.`);
  const out = [head.join(" "), ""];
  for (const g of grades) {
    const head = `  ${g.run.skillName}${g.run.kind === "skill-stays-out" ? " (should stay out)" : ""}  "${g.run.prompt}"  (${g.run.turns} ${g.run.turns === 1 ? "turn" : "turns"})`;
    if (g.state === "not-run") out.push(`${head}  not run yet`);
    else if (g.state === "no-reply") out.push(`${head}  the session has no reply from Claude, so it did not run`);
    else if (g.state === "loaded") out.push(`${head}  loaded (${g.proof})`);
    else if (g.state === "stayed-out") out.push(`${head}  left alone: ${g.proof}`);
    else if (g.state === "loaded-anyway") out.push(`${head}  not left alone: ${g.why}`);
    // A run with no load may only have been cut short by its cap, so the cap is said with it.
    else out.push(`${head}  not loaded: ${g.why === "Claude loaded no skill." ? `Claude loaded no skill within ${g.run.turns} ${g.run.turns === 1 ? "turn" : "turns"}.` : g.why}`);
  }
  return out.join("\n");
}
