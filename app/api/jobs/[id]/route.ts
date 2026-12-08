import type { NextRequest } from "next/server";
import { findJob, findLoop } from "@/src/core/data";
import { notFound, ok, snap } from "../../_lib";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = snap(req);
  const job = findJob(s, id);
  return job ? ok(req, { job, ratingLoop: findLoop(s, id) }) : notFound("job");
}
