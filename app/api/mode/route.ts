import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { devSample, resetSample } from "@/src/core/data";
import { modeOf } from "../_lib";

const Body = z.object({ mode: z.enum(["auto", "empty", "sample", "real"]), reset: z.boolean().optional() });

export async function GET(req: NextRequest) {
  return NextResponse.json({ mode: modeOf(req) });
}

/** Picks the data the app shows. "auto" = empty until a scan, then your repo. */
export async function POST(req: NextRequest) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad-request", message: "mode must be auto, empty or real" }, { status: 400 });
  if (parsed.data.mode === "sample" && !devSample()) return NextResponse.json({ error: "bad-request", message: "mode must be auto, empty or real" }, { status: 400 });
  if (parsed.data.reset) resetSample();
  const res = NextResponse.json({ ok: true });
  if (parsed.data.mode === "auto") res.cookies.delete("rerunix-mode");
  else res.cookies.set("rerunix-mode", parsed.data.mode, { path: "/", sameSite: "strict", httpOnly: true });
  return res;
}
