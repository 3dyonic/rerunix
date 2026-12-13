/**
 * Where the Rerunix app is running, so a chat card can open the same page in it. The app writes its address to
 * .rerunix/app.json when it starts and removes it when it stops. A record whose process is gone counts as not running.
 */
import fs from "node:fs";
import path from "node:path";
import { rerunixDir, repoRoot } from "./paths";

const file = (root: string) => path.join(rerunixDir(root), "app.json");

export function writeAppLink(url: string, root = repoRoot(), pid = process.pid): void {
  fs.mkdirSync(rerunixDir(root), { recursive: true });
  fs.writeFileSync(file(root), JSON.stringify({ url, pid }, null, 2) + "\n");
}

export function clearAppLink(root = repoRoot(), pid = process.pid): void {
  try {
    const j = JSON.parse(fs.readFileSync(file(root), "utf8")) as { pid?: number };
    if (j.pid === pid) fs.rmSync(file(root));
  } catch {
    // Nothing written, or already gone.
  }
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // EPERM: the process is there but belongs to someone else.
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};

/** The app's address on this machine, or null when it is not running. Only a localhost address is used. */
export function readAppLink(root = repoRoot()): string | null {
  try {
    const j = JSON.parse(fs.readFileSync(file(root), "utf8")) as { url?: unknown; pid?: unknown };
    if (typeof j.url !== "string" || typeof j.pid !== "number") return null;
    if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(j.url)) return null;
    return alive(j.pid) ? j.url : null;
  } catch {
    return null;
  }
}

/** What a card says when the app is not running. */
export const APP_NOT_RUNNING = "The Rerunix app is not running. Start it with: npx rerunix";
