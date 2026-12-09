import "server-only";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { DataMode } from "@/src/api/schema";
import { defaultMode, snapshot, type Snapshot } from "@/src/core/data";
import { repoRoot } from "@/src/core/paths";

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

/** True when this repo's .mcp.json names the rerunix server, so Claude Code starts it. */
export function mcpConfigured(): boolean {
  try {
    const raw = fs.readFileSync(path.join(repoRoot(), ".mcp.json"), "utf8");
    const servers = (JSON.parse(raw) as { mcpServers?: Record<string, unknown> }).mcpServers ?? {};
    return Object.keys(servers).some((k) => k.toLowerCase().includes("rerunix"));
  } catch {
    return false;
  }
}
