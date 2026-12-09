import type { NextRequest } from "next/server";
import { ok, snap } from "../_lib";

/** Test runs and impact. Empty outside sample mode until Phase 2. */
export async function GET(req: NextRequest) {
  const s = snap(req);
  return ok(req, { testRuns: s.testRuns, impact: s.impact });
}
