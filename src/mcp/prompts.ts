/**
 * The local MCP server's prompts. Claude Code shows each one as /mcp__rerunix__<name>.
 * Each prompt only asks Claude to use the read tools in tools.ts, so it works on any scan.
 */
import { z } from "zod";

export interface McpPrompt {
  name: string;
  title: string;
  description: string;
  /** The argument it takes, if any, with the words shown to the person. */
  arg?: { name: "job" | "skill"; description: string };
  text: (args: Record<string, string | undefined>) => string;
}


export const MCP_PROMPTS: McpPrompt[] = [
  {
    name: "rate_job",
    title: "Run a job with and without its skill, then rate it",
    description: "Your Claude runs the job on a file twice, with the skill and with no skill, and saves both for you to rate in the app.",
    arg: { name: "job", description: "A job id, such as fix-error-messages" },
    text: ({ job }) =>
      [
        `Run the job "${job}" with and without each skill that claims it, so I can rate the outputs in Rerunix.`,
        `1. Use the rerunix tool get_job for "${job}" to see the skills that claim it. Pick one or two real files in this repo where the job applies.`,
        "2. For each skill and file, start a fresh subagent that first reads that skill's SKILL.md and follows it to do the job on the file. Do not change the file; return the output as short items (a key and its text).",
        "3. Start a second fresh subagent with the same job and file but no skill: tell it not to open any SKILL.md or use any skill. Same output shape, same keys where they match.",
        "4. Call the rerunix tool record_pair once per skill and file with both outputs, how each side ran, and noSkillLoaded false.",
        "5. Tell me how many pairs are waiting, and that I can rate them on the job page in the Rerunix app.",
        "Never write a rating or a verdict yourself: the person rates.",
      ].join("\n"),
  },
  {
    name: "skills_for_job",
    title: "Which skills do this job?",
    description: "Finds the skills in this repo that say they do a job, with the line in each SKILL.md that says so.",
    arg: { name: "job", description: "A job id or plain words, such as fix-error-messages" },
    text: ({ job }) =>
      `Use the rerunix tools list_jobs and get_job to find the job closest to "${job}". List every skill that claims it, with the SKILL.md line that says so and whether a test run has proved it.`,
  },
  {
    name: "compare_skills",
    title: "Compare the skills for a job",
    description: "Puts the skills that claim one job side by side: what each promises, its state and any test results.",
    arg: { name: "job", description: "A job id or plain words, such as write-tests" },
    text: ({ job }) =>
      `Use the rerunix tools get_job and get_skill to compare the skills that claim the job "${job}". For each skill give its promise lines, its state and any test result, then say which one has the most evidence. Do not guess a winner where there are no results; say "not tested yet".`,
  },
  {
    name: "explain_skill",
    title: "What does this skill promise?",
    description: "Reads one skill: its purpose, the jobs it claims and the lines that make each promise.",
    arg: { name: "skill", description: "The skill name, such as write-commit-messages" },
    text: ({ skill }) =>
      `Use the rerunix tool get_skill for "${skill}" and explain in plain words what it says it does, which jobs it claims, and the exact lines behind each claim.`,
  },
  {
    name: "skill_in_real_use",
    title: "Does Claude follow this skill?",
    description: "Shows what happened to a skill's lines in your own past sessions: followed, skipped or broken, and which lines only words hold.",
    arg: { name: "skill", description: "The skill name, such as write-commit-messages" },
    text: ({ skill }) =>
      `Use the rerunix tools get_real_use and get_anatomy for "${skill}". Tell me in how many sessions it was loaded, then list the lines that were skipped or broken with how many sessions each count comes from, and the lines that only words hold. Give the counts as they are and do not add a score or a verdict of your own. If the answer says reading sessions is not allowed, tell me where to allow it.`,
  },
  {
    name: "skill_sources",
    title: "Where do my skills come from?",
    description: "Groups the skills in this repo by where they came from, with a count for each source.",
    text: () =>
      `Use the rerunix tools list_sources and list_skills to group my skills by where they came from. Give each source with its skill count, biggest first.`,
  },
  {
    name: "untestable_skills",
    title: "Which skills can't be tested yet?",
    description: "Finds skills that name no job or whose front matter can't be read, so nothing can test them yet.",
    text: () =>
      `Use the rerunix tool list_skills to find skills with no jobs or with a problem reading them. List each with its path and what to fix in its SKILL.md.`,
  },
  {
    name: "shared_jobs",
    title: "Which jobs do several skills claim?",
    description: "Lists the jobs that two or more skills say they do, the places where skills overlap.",
    text: () =>
      `Use the rerunix tool list_jobs to find the jobs two or more skills claim. List each job with the skills that claim it, most skills first.`,
  },
  {
    name: "check_skill",
    title: "Check a skill before relying on it",
    description: "Checks one skill by fixed rules and shows which of its lines Claude skipped or broke in your past sessions.",
    arg: { name: "skill", description: "The skill name, such as write-commit-messages" },
    text: ({ skill }) =>
      `Use the rerunix tools get_check and get_real_use for "${skill}". From get_check, give what is missing or broken first, each with its SKILL.md line. From get_real_use, give the lines Claude skipped or broke, each with the sessions its count comes from. If reading sessions is not allowed, give the step the answer names. Say what is not checked, and why. Do not add a verdict of your own.`,
  },
  {
    name: "proof_cost",
    title: "What would proving a job cost?",
    description: "Shows what proving a job would run and cost, before anything runs. Nothing runs until you start it.",
    arg: { name: "job", description: "A job id, such as fix-error-messages" },
    text: ({ job }) =>
      `Use the rerunix tool estimate_job for "${job}". Show each side that would run, the runs per side, and the tokens a run costs where the answer gives them; where it gives no figure, say so with its reason. Then give the two ways to run it: the commands for the Code tab, which I run, or the Rerunix app after I confirm the estimate there. Do not run any of the commands yourself.`,
  },
  {
    name: "open_app",
    title: "Open the Rerunix app",
    description: "Opens the Rerunix app over this repo, on this machine only.",
    text: () =>
      "Start the Rerunix app over this repo in the background with `npx rerunix --no-open`, wait for the line that gives its address, and tell me the address. The app runs on this machine only and keeps running until I stop it.",
  },
];

/** The slash command Claude Code shows for a prompt. */
export const slashCommand = (p: McpPrompt) => `/mcp__rerunix__${p.name}`;

/** The zod shape the MCP server registers for a prompt's argument. */
export const promptArgs = (p: McpPrompt) => (p.arg ? { [p.arg.name]: z.string().describe(p.arg.description) } : undefined);
