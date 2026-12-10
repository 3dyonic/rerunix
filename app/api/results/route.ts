import type { NextRequest } from "next/server";
import { ok, snap } from "../_lib";
import { allJudged } from "@/src/core/runs";

/** Test runs, impact, and the judged runs by source. */
export async function GET(req: NextRequest) {
  const s = snap(req);
  return ok(req, { testRuns: s.testRuns, impact: s.impact, judged: allJudged() });
}
