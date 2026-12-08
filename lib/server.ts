import "server-only";
import { cookies } from "next/headers";
import { DataMode } from "@/src/api/schema";
import { defaultMode, snapshot, type Snapshot } from "@/src/core/data";

export const MODE_COOKIE = "rerunix-mode";

export async function currentMode(): Promise<DataMode> {
  const jar = await cookies();
  const parsed = DataMode.safeParse(jar.get(MODE_COOKIE)?.value);
  return parsed.success ? parsed.data : defaultMode();
}

/** Everything a screen needs, for the mode the person picked. */
export async function getSnapshot(): Promise<Snapshot> {
  return snapshot(await currentMode());
}
