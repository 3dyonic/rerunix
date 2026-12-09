import type { NextRequest } from "next/server";
import { z } from "zod";
import { answerSessionLogs, sessionLogsAllowed } from "@/src/core/config";
import { bad, ok } from "../_lib";

const Body = z.object({ allowed: z.boolean() });

/** Whether the person has let Rerunix read the session logs on this machine. */
export async function GET(req: NextRequest) {
  return ok(req, { allowed: sessionLogsAllowed() ?? null });
}

/** The person's answer. Saved in the repo's Rerunix settings; nothing is read here. */
export async function POST(req: NextRequest) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return bad("Send { allowed: true } or { allowed: false }.");
  answerSessionLogs(body.data.allowed);
  return ok(req, { allowed: body.data.allowed });
}
