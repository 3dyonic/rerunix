import { NextResponse, type NextRequest } from "next/server";
import { guardRequest } from "@/src/core/guard";

/** Every request passes the local guard first (RER-90): this machine only, and changes only from the app's own pages. */
export function proxy(req: NextRequest) {
  const verdict = guardRequest({
    method: req.method,
    host: req.headers.get("host"),
    origin: req.headers.get("origin"),
    secFetchSite: req.headers.get("sec-fetch-site"),
    contentType: req.headers.get("content-type"),
  });
  if (verdict.ok) return NextResponse.next();
  return NextResponse.json({ error: "forbidden", message: verdict.message }, { status: 403 });
}

export const config = { matcher: "/:path*" };
