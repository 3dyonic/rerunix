import { NextResponse, type NextRequest } from "next/server";
import { modeOf, readOnly } from "../_lib";

export async function GET(req: NextRequest) {
  return NextResponse.json({ mode: modeOf(req) });
}

/** No screen switches the data. A scan switches the app to your repo. */
export async function POST() {
  return readOnly();
}
