import { readOnly } from "../../../_lib";

/** Adding a test from a disagreement is not built for a real repo. Nothing writes through this route. */
export async function POST() {
  return readOnly();
}
