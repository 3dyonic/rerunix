import { NextResponse, type NextRequest } from "next/server";
import { DataMode } from "@/src/api/schema";
import { defaultMode, devSample, PHASE_2, snapshot } from "@/src/core/data";

export function modeOf(req: NextRequest): DataMode {
  const parsed = DataMode.safeParse(req.cookies.get("rerunix-mode")?.value);
  // The made-up repo is for this project's own checks only.
  return parsed.success && (parsed.data !== "sample" || devSample()) ? parsed.data : defaultMode();
}

export const snap = (req: NextRequest) => snapshot(modeOf(req));

/** Every answer says whether it is sample data, so no caller can mistake it for a real result. */
export function ok<T>(req: NextRequest, data: T, init?: ResponseInit) {
  const mode = modeOf(req);
  return NextResponse.json({ mode, sample: mode === "sample", data }, init);
}

export const notFound = (what: string) => NextResponse.json({ error: "not-found", message: `No ${what} with that id.` }, { status: 404 });
export const notYet = () => NextResponse.json({ error: "not-yet", message: PHASE_2 }, { status: 501 });
export const bad = (message: string, status = 400) => NextResponse.json({ error: "bad-request", message }, { status });
/** A route that only reads. Ratings, the proof confirm, scan, sources and the session answer are the writes the app keeps. */
export const readOnly = () => NextResponse.json({ error: "read-only", message: "This part of the app only reads." }, { status: 405, headers: { allow: "GET" } });
