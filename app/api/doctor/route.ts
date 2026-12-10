import type { NextRequest } from "next/server";
import { sessionLogsAllowed } from "@/src/core/config";
import { absolute, repoRoot } from "@/src/core/paths";
import { doctorFor } from "@/src/core/skill-doctor";
import { ok, snap } from "../_lib";

/** Skill doctor's report next to Rerunix's own count. Reads only when the person has allowed it. ?all=1 reads every folder. */
export async function GET(req: NextRequest) {
  if (sessionLogsAllowed() !== true) return ok(req, { state: "not-allowed" as const });
  const skills = snap(req).skills.map((s) => ({ name: s.name, file: absolute(s.path) }));
  return ok(req, doctorFor(repoRoot(), { allFolders: req.nextUrl.searchParams.get("all") === "1", skills }));
}
