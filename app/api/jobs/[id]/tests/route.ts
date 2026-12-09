import type { NextRequest } from "next/server";
import { z } from "zod";
import { acceptTest, findLoop } from "@/src/core/data";
import { bad, modeOf, ok, snap } from "../../../_lib";

/** Accepts a proposed test from a disagreement between a rating and a script. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = z.object({ disagreementId: z.string() }).safeParse(await req.json().catch(() => null));
  if (!body.success) return bad("Send the disagreementId.");
  const r = acceptTest(modeOf(req), id, body.data.disagreementId);
  if (!r.ok) return Response.json({ error: "rejected", message: r.message }, { status: r.status });
  return ok(req, findLoop(snap(req), id));
}
