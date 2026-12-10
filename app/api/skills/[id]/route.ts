import type { NextRequest } from "next/server";
import { findSkill, jobsForSkill } from "@/src/core/data";
import { anatomyFor, checkFor } from "@/src/core/anatomy-view";
import { observedUse } from "@/src/core/real-use";
import { notFound, ok, snap } from "../../_lib";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = snap(req);
  const skill = findSkill(s, id);
  if (!skill) return notFound("skill");
  return ok(req, {
    skill,
    jobs: jobsForSkill(s, id).map((j) => ({ id: j.id, title: j.title, state: j.state })),
    promises: s.promises.find((p) => p.skillId === id) ?? null,
    anatomy: anatomyFor(s, id),
    check: checkFor(s, id),
    observed: observedUse(s, id),
    testRun: s.testRuns.find((t) => t.skillId === id) ?? null,
  });
}
