import type { NextRequest } from "next/server";
import { z } from "zod";
import { addSource, removeSource } from "@/src/core/config";
import { bad, modeOf, ok, snap } from "../_lib";

export async function GET(req: NextRequest) {
  return ok(req, snap(req).sources);
}

/** Adds a folder of skills on this machine. Rescan to read it. */
export async function POST(req: NextRequest) {
  if (modeOf(req) === "sample") return bad("Turn off sample data to change your own sources.", 409);
  const body = z.object({ path: z.string(), label: z.string().optional() }).safeParse(await req.json().catch(() => null));
  if (!body.success) return bad("Send the folder path.");
  const result = addSource(body.data);
  return result.ok ? ok(req, result.source, { status: 201 }) : bad(result.message, 422);
}

export async function DELETE(req: NextRequest) {
  if (modeOf(req) === "sample") return bad("Turn off sample data to change your own sources.", 409);
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (id === "repo") return bad("The repo itself is always a source.", 422);
  return removeSource(id) ? ok(req, { removed: id }) : bad("No source with that id.", 404);
}
