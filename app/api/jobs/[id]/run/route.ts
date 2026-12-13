import { readOnly } from "../../../_lib";

/** Runs are started from the proof confirm, not here. Nothing writes through this route. */
export async function POST() {
  return readOnly();
}
