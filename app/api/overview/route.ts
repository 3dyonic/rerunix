import type { NextRequest } from "next/server";
import { overview } from "@/src/core/data";
import { ok, snap } from "../_lib";

export async function GET(req: NextRequest) {
  return ok(req, overview(snap(req)));
}
