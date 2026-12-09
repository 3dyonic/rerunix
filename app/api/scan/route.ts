import { NextResponse } from "next/server";
import { scan, writeScan } from "@/src/core/scan";

/** Runs the read-only scan of this repo and its sources, and switches the app to your repo. */
export async function POST() {
  const result = scan();
  writeScan(result);
  const res = NextResponse.json({
    mode: "real",
    sample: false,
    data: { skills: result.skills.length, jobs: result.jobs.length, problems: result.problems, scannedAt: result.scannedAt },
  });
  res.cookies.delete("rerunix-mode");
  return res;
}
