/**
 * The local MCP server's tools. Read only: they answer from the same data as the app.
 * Every answer carries the mode and says "Sample data" when it is.
 */
import path from "node:path";
import { historyFor } from "../core/history";
import { z } from "zod";
import type { DataMode } from "../api/schema";
import { recordPair } from "../core/loops";
import { absolute, repoRoot, resolveSkillPath } from "../core/paths";
import { anatomyFor, checkFor } from "../core/anatomy-view";
import { observedUse } from "../core/real-use";
import { sessionLogsAllowed } from "../core/config";
import { doctorFor } from "../core/skill-doctor";
import { allJudged } from "../core/runs";
import { hooksReport } from "../core/hooks";
import { rankingText } from "../core/ranking";
import { proofPlan } from "../core/proof-plan";
import { agentStatus } from "../core/agent-status";
import { SESSIONS_STEP, withSteps } from "./commands";
import { inChat } from "./home";
import { proveAsk } from "./card-views";
import { REAL_USE_WHERE, startAnswer } from "./journeys";
import { scan, writeScan } from "../core/scan";
import { checkAnswer } from "../core/draft-check";
import { readScan } from "../core/scan";
import { jobVerdictFor, verdictWords } from "../core/job-verdict";
import { findJob, findLoop, findSkill, jobsForSkill, originLabel, overview, snapshot } from "../core/data";
import { jobsAnswer } from "./limits";

export const MCP_TOOLS = [
  { name: "get_started", description: "Call it first. What Rerunix is and never does, whether it is ready here, and the journeys the person can start: for each, the tools to call in order and the one step that is the person's own. Shows a card with a button for each journey.", input: {} },
  { name: "read_skills", description: "Reads the person's skills and the jobs each says it does: in chat, the skills Claude keeps for their account; in a project, the project's own; and always ~/.claude/skills and installed plugins. Writes only Rerunix's own record. Runs no model and spends no tokens. Call it when the skills are not read yet, or when they changed.", input: {} },
  { name: "get_status", description: "Whether Rerunix can answer yet: when the skills were read, how many skills and jobs it found, whether the person allowed reading past sessions, whether sample data is on, and the steps the person can take for what is missing. It reads only Rerunix's own record.", input: {} },
  { name: "list_sources", description: "Where Rerunix looks for skills: this repo and any folders you added, with a skill count each.", input: {} },
  { name: "list_skills", description: "Every skill found, with its source, path, plain purpose, the jobs it claims and its state (not run, proven, changed since proof, can't read).", input: { source: z.string().optional().describe("Only skills from this source id") } },
  { name: "get_skill", description: "One skill: its description, the jobs it claims with the SKILL.md line that says so, and its promises and test results when there are any.", input: { id: z.string().describe("The skill id, usually its name") } },
  {
    name: "list_jobs",
    description:
      "The jobs your skills say they do. Jobs two skills share are one job, so they can be compared. A long list is cut short: at most 50 jobs, the most-claimed first, each naming its first 5 skills, and total says how many there are. Pass query to find others by words in their id or title. Skills that name no job are counted in noJobFoundYetTotal, with the first few named under noJobFoundYet, each with why.",
    input: { query: z.string().optional().describe("Words to find jobs by, in their id or title, such as error messages") },
  },
  { name: "get_job", description: "One job: which skills claim it, the checks that judge it, and the result of the last with-and-without run when there is one. ranking ranks the skills only when two or more have fair runs with and without them on the same task; otherwise it says \"Not enough proof to choose yet\" and what each skill is missing. Every rank lists its runs, checks and lines. Ratings (ratingLoop) are kept apart from the ranking.", input: { id: z.string().describe("The job id, such as fix-error-messages") } },
  { name: "estimate_job", description: "What proving one job would run and cost, before anything runs: each skill that claims it and a run with no skill, on the same input, with the tokens a run costs where runs here reported it. It runs nothing and spends no tokens. Nothing runs until the person says yes to it. Then, in Claude Code, run the commands it gives; in chat, do the job yourself with and without each skill and save each pair with record_pair.", input: { id: z.string().describe("The job id, from list_jobs") } },
  { name: "get_results", description: "Test-run summaries per skill (benefit, clear use, consistency, clean output), impact grades, and judged runs (judged): per skill, the runs Rerunix scored with its proven tests, by source (staged with the skill, staged without it, live turns), side by side and never added together. Empty until runs exist.", input: {} },
  { name: "get_anatomy", description: "One skill taken apart line by line: what kind each line is (when, input, step, promise, rule) and what holds it (a script, a tool, a template, or words only). Read from the SKILL.md by fixed rules; no model sorts the lines.", input: { id: z.string().describe("The skill id, usually its name") } },
  { name: "get_check", description: "One skill checked by fixed rules: its front matter fields and which ones Claude Code reads, its parts (when, inputs, steps, rules, output, examples, done check), its inputs and what happens when one is missing, its output templates, every never, always and must rule, its done criteria and which a fixed rule could check, the files it bundles and which lines point to each, and whether its allowed tools fit the commands it runs. Reads the SKILL.md and its folder only; no model, no sessions.", input: { id: z.string().describe("The skill id, usually its name") } },
  { name: "get_real_use", description: "What happened to one skill's lines in the person's own past Claude Code sessions on this machine: in how many sessions the skill was loaded, and per line how often it was followed, skipped or broken, with the sample size and the line of the session that proves it. Answers \"not allowed\" until the person presses Allow on the Rerunix card. Also what happened around each load (afterLoad): who loaded it, whether it was read in full, files opened, step order, tools outside its list, repeated edits, failed commands run again, where the output went, and claims of done. Counts only what fixed checks can see; the rest is listed as not judged.", input: { id: z.string().describe("The skill id, usually its name"), line: z.string().optional().describe("One line to show in the card, by its id or its number in SKILL.md. Leave it out for the line that needs a look most.") } },
  { name: "get_skill_doctor", description: "Claude Code's /skill-doctor report, found in the person's session logs, next to Rerunix's own count for the same skills: uses and last use, each difference with its cause or \"not explained\". The listing cost (every turn) and a full load (once per run) are shown side by side, never compared. Reads this repo's sessions unless allFolders is true. Answers \"not allowed\" until the person allows reading sessions.", input: { allFolders: z.boolean().optional().describe("Read every folder's sessions, as skill doctor does") } },
  { name: "get_history", description: "One skill's history from its judged runs and git: whether its files changed since the run that last proved it (and which), whether Claude Code or the model changed since then (the newest session here, read only when the person allowed reading sessions), its last runs by source (staged with, staged without, live) never added together, and for each file Claude wrote with the skill, whether it was committed, as written or changed, and whether it is still there. What can't be read is listed as not checked, with the reason.", input: { id: z.string().describe("The skill id, usually its name") } },
  { name: "get_hooks", description: "Rerunix's own hooks in this repo: which are installed, and whether each still points to a Rerunix that is there. From the person's session logs: how often each hook ran and in how many sessions, how long Claude Code waited for it (median, longest, total), runs that failed, blocked or timed out, and the log file and line of the last run. Other hooks are not counted. The log part answers \"not allowed\" until the person allows reading sessions.", input: {} },
  {
    name: "check_draft",
    description:
      "Checks a drafted answer before you send it: lists every number in the draft that none of the Rerunix answers you pass holds, so no count is made up. A fixed rule does it; it reads nothing else and writes nothing. Pass the JSON text of the Rerunix answers the draft came from.",
    input: {
      draft: z.string().describe("The answer you are about to give the person"),
      answers: z.array(z.string()).describe("The JSON text of each Rerunix answer the draft came from"),
    },
  },
  {
    name: "record_pair",
    description:
      "Saves one with-and-without run of a job so the person can rate it on the card. Call it only after the person said yes to the proof, once per skill and input, after doing the job twice: once following the skill, once without it (a fresh subagent with no skill loaded where you can). Never rate the pair yourself. The only tool you can call that writes, and only to Rerunix's own record.",
    input: {
      job: z.string().describe("The job id, from list_jobs"),
      skill: z.string().describe("The skill id, from get_job"),
      file: z.string().describe("What the job ran on: a file in the project, or in chat a short name for the input"),
      withSkill: z.array(z.object({ key: z.string(), text: z.string() })).describe("The output with the skill, as short items: a key such as a message id or line, and its text"),
      noSkill: z.array(z.object({ key: z.string(), text: z.string() })).describe("The output with no skill, same keys where they match"),
      withSkillRun: z.string().describe("How the skill side ran, such as: fresh subagent, read SKILL.md first"),
      noSkillRun: z.string().describe("How the no-skill side ran, such as: fresh subagent, told not to open any SKILL.md"),
      noSkillLoaded: z.literal(false).describe("Must be false: the no-skill side never saw the skill"),
    },
  },
] as const;

export type ToolName = (typeof MCP_TOOLS)[number]["name"];

export function mcpConfig() {
  return { mcpServers: { rerunix: { command: "npx", args: ["rerunix", "mcp"] } } };
}

/** True when a tool's answer is a refusal or an error, so the MCP client can tell it from a result. */
export function isToolError(answer: unknown): boolean {
  const data = (answer as { data?: unknown } | null)?.data;
  return !!data && typeof data === "object" && (typeof (data as { error?: unknown }).error === "string" || (data as { saved?: unknown }).saved === false);
}

/** What get_status answers, and what its card shows. */
export function statusFor(mode: DataMode, root: string) {
  const allowed = sessionLogsAllowed(root);
  return withSteps(mode === "sample" ? agentStatus(null, allowed, true) : agentStatus(mode === "real" ? readScan(root) : null, allowed));
}

/** Runs a tool and returns the JSON it answers with. */
export function callTool(name: ToolName, args: Record<string, unknown>, mode: DataMode, root?: string): unknown {
  const s = snapshot(mode, root);
  const wrap = (data: unknown) => ({
    mode: s.mode,
    note: s.sample ? "Sample data: a made-up repo that shows every screen. Not real results." : s.mode === "empty" ? "The skills are not read yet. Call read_skills." : "From the read-only scan of this repo.",
    data,
  });
  switch (name) {
    case "get_started":
      return wrap(startAnswer(statusFor(s.mode, root ?? repoRoot())));
    case "read_skills": {
      if (s.sample) return wrap({ error: "Sample data is on. Turn it off in the Rerunix app to scan your own repo." });
      const r = root ?? repoRoot();
      const result = scan(r);
      writeScan(result, r);
      return wrap({ read: true, skills: result.skills.length, jobs: result.jobs.length });
    }
    case "get_status":
      return wrap(statusFor(s.mode, root ?? repoRoot()));
    case "check_draft": {
      const answers: unknown[] = [];
      const bad: number[] = [];
      (Array.isArray(args.answers) ? args.answers : []).forEach((a, i) => {
        try {
          answers.push(JSON.parse(String(a)));
        } catch {
          answers.push(String(a));
          bad.push(i + 1);
        }
      });
      if (!answers.length) return wrap({ error: "Pass the JSON text of the Rerunix answers the draft came from, in answers." });
      const r = checkAnswer(String(args.draft ?? ""), answers);
      return wrap({ ...r, ...(bad.length ? { notJson: bad, note: "These answers are not JSON, so only the numbers written in them were read." } : {}), next: r.ok ? "Every number in the draft is in a Rerunix answer." : "Take these numbers out, or quote the Rerunix answer they come from." });
    }
    case "list_sources":
      // In chat there is no project: its empty source is left out.
      return wrap(s.sources.filter((x) => !(x.id === "repo" && x.skillCount === 0)));
    case "list_skills":
      return wrap(
        s.skills
          .filter((k) => !args.source || k.sourceId === args.source)
          .map((sk) => ({ ...sk, source: originLabel(sk) })).map(({ id, name, source, sourceId, path, purpose, state, jobIds, problem }) => ({ id, name, source, sourceId, path, purpose, state, jobIds, ...(problem ? { problem } : {}) })),
      );
    case "get_skill": {
      const id = String(args.id ?? "");
      const skill = findSkill(s, id);
      if (!skill) return wrap({ error: `No skill with id "${id}". Call list_skills for the ids.` });
      return wrap({
        skill,
        jobs: jobsForSkill(s, id).map((j) => ({ id: j.id, title: j.title, quote: j.claims.find((c) => c.skillId === id)?.quote })),
        promises: s.promises.find((p) => p.skillId === id) ?? null,
        testRun: s.testRuns.find((t) => t.skillId === id) ?? null,
      });
    }
    case "list_jobs":
      return wrap(jobsAnswer(s, typeof args.query === "string" ? args.query : undefined));
    case "estimate_job": {
      const id = String(args.id ?? "");
      if (!findJob(s, id)) return wrap({ error: `No job with id "${id}". Call list_jobs for the ids.` });
      const plan = proofPlan(s, id, root ?? repoRoot());
      if (!plan) return wrap({ error: `No skill claims the job "${id}", so there is nothing to prove.` });
      // In chat there is nothing to run commands in: after the person's yes, Claude does the job itself.
      if (inChat()) {
        return wrap({ ...plan, commands: undefined, afterYes: proveAsk(plan, true).ask });
      }
      return wrap(plan);
    }
    case "get_job": {
      const id = String(args.id ?? "");
      const job = findJob(s, id);
      if (!job) return wrap({ error: `No job with id "${id}". Call list_jobs for the ids.` });
      // The ranking is read from judged runs in this repo; the sample has none, so it says so.
      const ranked =
        s.mode === "real"
          ? jobVerdictFor(
              job.claims.map((c) => {
                const sk = findSkill(s, c.skillId);
                return { id: c.skillId, dir: sk ? path.dirname(resolveSkillPath(sk.path, root ?? repoRoot())) : null };
              }),
              root ?? repoRoot(),
            )
          : null;
      const ranking = ranked?.ranking ?? null;
      return wrap({
        job,
        ranking: ranking ? { ...ranking, text: rankingText(ranking) } : { notChecked: "The sample has no judged runs, so there is no ranking." },
        verdict: ranked ? { ...ranked.verdict, ...verdictWords(ranked.verdict, (id) => findSkill(s, id)?.name ?? id), changes: ranked.changes } : null,
        ratingLoop: findLoop(s, id),
      });
    }
    case "get_anatomy": {
      const id = String(args.id ?? "");
      if (!findSkill(s, id)) return wrap({ error: `No skill with id "${id}". Call list_skills for the ids.` });
      const anatomy = anatomyFor(s, id);
      return wrap(anatomy ?? { error: `The SKILL.md of "${id}" could not be read.` });
    }
    case "get_check": {
      const id = String(args.id ?? "");
      if (!findSkill(s, id)) return wrap({ error: `No skill with id "${id}". Call list_skills for the ids.` });
      if (s.mode !== "real") return wrap({ error: s.sample ? "The check reads a real SKILL.md. Sample data is on: turn it off to check your own skills." : "Scan the repo first: npx rerunix scan" });
      return wrap(checkFor(s, id) ?? { error: `The SKILL.md of "${id}" could not be read.` });
    }
    case "get_real_use": {
      const id = String(args.id ?? "");
      if (!findSkill(s, id)) return wrap({ error: `No skill with id "${id}". Call list_skills for the ids.` });
      const use = observedUse(s, id, root ?? repoRoot());
      if (!use) return wrap({ error: `Nothing to show for "${id}" yet.` });
      // In chat there is no record of past work to read: say where real use is seen, before anything else.
      if (inChat()) return wrap({ state: "not-here", where: REAL_USE_WHERE, skillSide: use.skillSide });
      if (use.state === "not-allowed")
        return wrap({ state: use.state, next: SESSIONS_STEP });
      return wrap(use);
    }
    case "get_skill_doctor": {
      const r = root ?? repoRoot();
      if (sessionLogsAllowed(r) !== true) return wrap({ state: "not-allowed", next: SESSIONS_STEP });
      return wrap(doctorFor(r, { allFolders: args.allFolders === true, skills: s.skills.map((k) => ({ name: k.name, file: absolute(k.path) })) }));
    }
    case "get_history": {
      const id = String(args.id ?? "");
      const skill = findSkill(s, id);
      if (!skill) return wrap({ error: `No skill with id "${id}". Call list_skills for the ids.` });
      if (s.mode === "sample") return wrap({ error: "History belongs to your own repo. Sample data is on: turn it off to see it." });
      return wrap(historyFor({ id: skill.id, file: absolute(skill.path) }, root ?? repoRoot()));
    }
    case "get_hooks":
      if (s.mode === "sample") return wrap({ error: "Hooks belong to your own repo. Sample data is on: turn it off to see them." });
      return wrap(hooksReport(root ?? repoRoot()));
    case "record_pair": {
      if (s.mode !== "real") return wrap({ saved: false, reason: s.sample ? "Sample data is on. Turn it off to record real runs." : "The skills are not read yet. Call read_skills first." });
      const job = findJob(s, String(args.job));
      const skill = findSkill(s, String(args.skill));
      if (!job || !skill) return wrap({ saved: false, reason: `No ${job ? "skill" : "job"} with that id. Use list_jobs and get_job.` });
      if (!job.claims.some((c) => c.skillId === skill.id)) return wrap({ saved: false, reason: `${skill.name} does not claim ${job.title}.` });
      if (args.noSkillLoaded !== false) return wrap({ saved: false, reason: "The no-skill side must run without the skill, so the comparison is real." });
      const pair = recordPair(root ?? repoRoot(), {
        jobId: job.id, jobTitle: job.title, skill, file: String(args.file),
        withSkill: args.withSkill as { key: string; text: string }[],
        noSkill: args.noSkill as { key: string; text: string }[],
        run: { withSkill: String(args.withSkillRun), noSkill: String(args.noSkillRun) },
      });
      return wrap({ saved: true, pair: pair.id, lines: pair.criteria.length, rate: "The person rates it on the card. Do not rate it or say which side is better." });
    }
    case "get_results":
      return wrap({ overview: overview(s), testRuns: s.testRuns, impact: s.impact, judged: allJudged(root ?? repoRoot()) });
  }
}
