/**
 * Opens the Rerunix app from a chat card. When the app is not running, it starts it on this machine, over the same
 * folder the connector reads, without a browser window, and waits for its address. Only the card's own button calls
 * this, so the app starts only when the person asks for it.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import { readAppLink } from "../core/app-link";

/** The Rerunix command this server runs from: dist/server.mjs, or bin/rerunix.mjs. */
export function rerunixBin(argv = process.argv, env: Record<string, string | undefined> = process.env): string | null {
  const bin = env.RERUNIX_BIN || argv[1];
  return bin && /(server|rerunix)\.m?js$/.test(bin) && fs.existsSync(bin) ? bin : null;
}

/** A page path inside the app: one leading slash, no host. */
export const appPathOk = (p: string) => /^\/(?!\/)[\w\-./%?=&]*$/.test(p);

export type OpenApp = { url: string; started: boolean } | { error: string };

export async function openApp(root: string, page: string, opts: { bin?: string | null; waitMs?: number } = {}): Promise<OpenApp> {
  if (!appPathOk(page)) return { error: "That is not a page of the Rerunix app." };
  const have = readAppLink(root);
  if (have) return { url: have + page, started: false };
  const bin = opts.bin === undefined ? rerunixBin() : opts.bin;
  if (!bin) return { error: "The Rerunix app could not start from here." };
  const child = spawn(process.execPath, [bin, "--no-open"], {
    cwd: root,
    env: { ...process.env, RERUNIX_ROOT: root },
    detached: true,
    stdio: "ignore",
  });
  child.unref();
  const until = Date.now() + (opts.waitMs ?? 45_000);
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 300));
    const url = readAppLink(root);
    if (url) return { url: url + page, started: true };
    if (child.exitCode !== null) break;
  }
  return { error: "The Rerunix app did not start. Ask Claude to try again." };
}
