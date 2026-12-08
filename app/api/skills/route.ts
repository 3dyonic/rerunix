import type { NextRequest } from "next/server";
import { ok, snap } from "../_lib";

export async function GET(req: NextRequest) {
  return ok(req, snap(req).skills);
}
