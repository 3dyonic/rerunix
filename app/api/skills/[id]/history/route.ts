import type { NextRequest } from "next/server";
import { findSkill } from "@/src/core/data";
import { historyFor } from "@/src/core/history";
import { absolute } from "@/src/core/paths";
import { bad, notFound, ok, snap } from "../../../_lib";

/** Whether the skill, Claude Code or the model changed since it was last proven, its recent runs, and its files in git. Read only. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = snap(req);
  if (s.sample) return bad("History belongs to your own repo. Sample data has no runs.", 409);
  const skill = findSkill(s, id);
  if (!skill) return notFound("skill");
  return ok(req, historyFor({ id: skill.id, file: absolute(skill.path) }));
}
