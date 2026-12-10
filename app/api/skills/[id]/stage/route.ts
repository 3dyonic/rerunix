import type { NextRequest } from "next/server";
import { findSkill } from "@/src/core/data";
import { absolute } from "@/src/core/paths";
import { MAX_RUNS, runningStage, stagePlan, startStage } from "@/src/core/stage";
import { bad, notFound, ok, snap } from "../../../_lib";

function planOf(req: NextRequest, id: string, prompt: unknown, runs: unknown) {
  const s = snap(req);
  if (s.sample) return { error: bad("Runs need your own repo. Sample data has none to run.", 409) };
  const skill = findSkill(s, id);
  if (!skill) return { error: notFound("skill") };
  if (typeof prompt !== "string" || !prompt.trim()) return { error: bad("Give the task Claude should do in each run.") };
  const n = Number(runs);
  if (!Number.isInteger(n) || n < 1 || n > MAX_RUNS) return { error: bad(`Runs on each side must be a whole number from 1 to ${MAX_RUNS}.`) };
  const judge = { id: skill.id, name: skill.name, file: absolute(skill.path) };
  return { judge, plan: stagePlan(judge, prompt, n) };
}

/** What a run would do and cost, before anything starts. Read only. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const q = new URL(req.url).searchParams;
  const r = planOf(req, id, q.get("prompt"), q.get("runs") ?? "1");
  if (r.error) return r.error;
  return ok(req, { plan: r.plan, running: runningStage(id) });
}

/**
 * Starts the runs. They spend tokens on the person's own account, so the request must carry confirm: true and the
 * run count the person saw in the estimate.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { prompt?: unknown; runs?: unknown; confirm?: unknown; total?: unknown };
  const r = planOf(req, id, body.prompt, body.runs);
  if (r.error) return r.error;
  if (body.confirm !== true || body.total !== r.plan.total) return bad("Confirm the estimate first: nothing runs without it.", 409);
  if (runningStage(id)) return bad("Runs of this skill are already going. Wait for them to finish.", 409);
  const { job } = startStage(r.plan, r.judge);
  return ok(req, { job }, { status: 202 });
}
