import type { NextRequest } from "next/server";
import { readStage } from "@/src/core/stage";
import { notFound, ok } from "../../../../_lib";

/** How far a set of runs got. Read only. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string; job: string }> }) {
  const { id, job } = await ctx.params;
  const j = readStage(job);
  if (!j || j.skillId !== id) return notFound("run");
  return ok(req, { job: j });
}
