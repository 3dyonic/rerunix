import type { NextRequest } from "next/server";
import { z } from "zod";
import { RatingValue } from "@/src/api/schema";
import { finishPair, findLoop, ratePair } from "@/src/core/data";
import { bad, modeOf, notFound, ok, snap } from "../../../_lib";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const loop = findLoop(snap(req), id);
  return loop ? ok(req, loop) : notFound("rating list for this job");
}

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("rate"), pairId: z.string(), criterionId: z.string(), side: z.enum(["skill", "none"]), value: RatingValue }),
  z.object({ action: z.literal("finish"), pairId: z.string() }),
]);

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return bad("Send a rating: action, pairId and, to rate, criterionId, side and value.");
  const mode = modeOf(req);
  const r =
    body.data.action === "rate"
      ? ratePair(mode, id, body.data.pairId, body.data.criterionId, body.data.side, body.data.value)
      : finishPair(mode, id, body.data.pairId);
  if (!r.ok) return Response.json({ error: "rejected", message: r.message }, { status: r.status });
  return ok(req, findLoop(snap(req), id));
}
