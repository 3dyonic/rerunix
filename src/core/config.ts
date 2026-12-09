/**
 * Sources config (RER-67): where Rerunix looks for skills. Stored in .rerunix/config.json.
 * The repo itself is always a source and cannot be removed. Rerunix never fetches anything:
 * a source is a folder on this machine.
 */
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { configFile, ensureRerunixDir, repoRoot, rerunixDir } from "./paths";

export const SourceEntry = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  kind: z.enum(["folder"]),
  label: z.string().min(1),
  path: z.string().min(1),
});
export type SourceEntry = z.infer<typeof SourceEntry>;

export const Config = z.object({
  version: z.literal(1),
  sources: z.array(SourceEntry),
  /** The person's answer to "may Rerunix read this repo's Claude Code session logs?" (RER-112). Asked once. */
  sessionLogs: z.object({ allowed: z.boolean(), answeredAt: z.string() }).optional(),
});
export type Config = z.infer<typeof Config>;

const EMPTY: Config = { version: 1, sources: [] };

export function readConfig(root = repoRoot()): Config {
  const file = configFile(root);
  if (!fs.existsSync(file)) return EMPTY;
  try {
    return Config.parse(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    return EMPTY;
  }
}

export function writeConfig(config: Config, root = repoRoot()): void {
  ensureRerunixDir(root);
  fs.mkdirSync(rerunixDir(root), { recursive: true });
  fs.writeFileSync(configFile(root), JSON.stringify(Config.parse(config), null, 2) + "\n");
}

function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "source"
  );
}

export type AddResult = { ok: true; source: SourceEntry } | { ok: false; message: string };

/** Adds a folder source. The folder must exist; a relative path is read from the repo root. */
export function addSource(input: { path: string; label?: string }, root = repoRoot()): AddResult {
  const raw = input.path.trim();
  if (!raw) return { ok: false, message: "Enter the path to a folder of skills." };
  if (/^(https?:|git@)/.test(raw)) {
    return {
      ok: false,
      message: "Rerunix doesn't download anything. Clone the repo first, then add its folder.",
    };
  }
  const expanded = raw.startsWith("~") ? path.join(process.env.HOME || "", raw.slice(1)) : raw;
  const abs = path.resolve(root, expanded);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
    return { ok: false, message: `No folder at ${raw}. Check the path and try again.` };
  }
  const config = readConfig(root);
  if (config.sources.some((s) => path.resolve(root, s.path) === abs)) {
    return { ok: false, message: "That folder is already a source." };
  }
  const label = input.label?.trim() || path.basename(abs);
  let id = slug(label);
  while (id === "repo" || config.sources.some((s) => s.id === id)) id = `${id}-2`;
  const source: SourceEntry = { id, kind: "folder", label, path: abs };
  writeConfig({ ...config, sources: [...config.sources, source] }, root);
  return { ok: true, source };
}

export function removeSource(id: string, root = repoRoot()): boolean {
  if (id === "repo") return false;
  const config = readConfig(root);
  const next = config.sources.filter((s) => s.id !== id);
  if (next.length === config.sources.length) return false;
  writeConfig({ ...config, sources: next }, root);
  return true;
}

/** True, false, or undefined when the person has not been asked yet. */
export function sessionLogsAllowed(root = repoRoot()): boolean | undefined {
  return readConfig(root).sessionLogs?.allowed;
}

export function answerSessionLogs(allowed: boolean, root = repoRoot(), now = new Date()): void {
  writeConfig({ ...readConfig(root), sessionLogs: { allowed, answeredAt: now.toISOString() } }, root);
}
