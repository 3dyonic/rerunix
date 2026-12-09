/**
 * The local MCP server's tools (RER-65). Read only: they answer from the same data as the app.
 * Every answer carries the mode and says "Sample data" when it is.
 */
import { z } from "zod";
import type { DataMode } from "../api/schema";
import { findJob, findLoop, findSkill, jobsForSkill, originLabel, overview, snapshot } from "../core/data";

export const MCP_TOOLS = [
  { name: "list_sources", description: "Where Rerunix looks for skills: this repo and any folders you added, with a skill count each.", input: {} },
  { name: "list_skills", description: "Every skill found, with its source, path, plain purpose, the jobs it claims and its state (not run, proven, changed since proof, can't read).", input: { source: z.string().optional().describe("Only skills from this source id") } },
  { name: "get_skill", description: "One skill: its description, the jobs it claims with the SKILL.md line that says so, and its promises and test results when there are any.", input: { id: z.string().describe("The skill id, usually its name") } },
  { name: "list_jobs", description: "Every job your skills say they do. Jobs two skills share are one job, so they can be compared.", input: {} },
  { name: "get_job", description: "One job: which skills claim it, the checks that judge it, and the result of the last with-and-without run when there is one.", input: { id: z.string().describe("The job id, such as fix-error-messages") } },
  { name: "get_results", description: "Test-run summaries per skill (benefit, clear use, consistency, clean output) and impact grades. Empty until runs exist.", input: {} },
] as const;

export type ToolName = (typeof MCP_TOOLS)[number]["name"];

export function mcpConfig() {
  return { mcpServers: { rerunix: { command: "npx", args: ["rerunix", "mcp"] } } };
}

/** Runs a tool and returns the JSON it answers with. */
export function callTool(name: ToolName, args: Record<string, unknown>, mode: DataMode, root?: string): unknown {
  const s = snapshot(mode, root);
  const wrap = (data: unknown) => ({
    mode: s.mode,
    note: s.sample ? "Sample data: a made-up repo that shows every screen. Not real results." : s.mode === "empty" ? "Nothing scanned yet. Run `npx rerunix scan` in the repo." : "From the read-only scan of this repo.",
    data,
  });
  switch (name) {
    case "list_sources":
      return wrap(s.sources);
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
      return wrap(s.jobs.map((j) => ({ id: j.id, title: j.title, category: j.category, state: j.state, skills: j.claims.map((c) => c.skillId), verdict: j.result?.title ?? null })));
    case "get_job": {
      const id = String(args.id ?? "");
      const job = findJob(s, id);
      if (!job) return wrap({ error: `No job with id "${id}". Call list_jobs for the ids.` });
      return wrap({ job, ratingLoop: findLoop(s, id) });
    }
    case "get_results":
      return wrap({ overview: overview(s), testRuns: s.testRuns, impact: s.impact });
  }
}
