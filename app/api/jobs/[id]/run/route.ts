import type { NextRequest } from "next/server";
import { findJob } from "@/src/core/data";
import { modeOf, notFound, notYet, ok, snap } from "../../../_lib";

/** Starts a with-and-without run. Real runs arrive in Phase 2; sample mode replays a recorded one. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (modeOf(req) !== "sample") return notYet();
  const job = findJob(snap(req), id);
  if (!job) return notFound("job");
  return ok(req, { runId: `sample-${id}`, estimate: job.estimate, replay: job.result !== null }, { status: 202 });
}
