import type { NextRequest } from "next/server";
import { hooksReport } from "@/src/core/hooks";
import { repoRoot } from "@/src/core/paths";
import { bad, ok, snap } from "../_lib";

/** Rerunix's own hooks in this repo: which are on, and, once the person allowed reading sessions, what the logs show. Read only. */
export async function GET(req: NextRequest) {
  if (snap(req).sample) return bad("Hooks belong to your own repo. Sample data has none.", 409);
  return ok(req, hooksReport(repoRoot()));
}
