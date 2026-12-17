/**
 * Where Rerunix reads skills when it runs for Claude chat: no project, no folder to set. It keeps its record in a
 * folder of its own in the home folder, and reads the skills Claude Desktop keeps on disk for the person's account,
 * plus ~/.claude/skills and installed plugins, which the scan always reads. The engine is not changed: this only
 * picks the folder it starts from and the sources it reads.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { addSource, readConfig } from "../core/config";
import { scan, writeScan } from "../core/scan";

export const CLAUDE_SKILLS_LABEL = "Your Claude skills";

/** True when the connector runs for Claude chat, with no project: then a proof runs in the chat itself. */
export function inChat(env: Record<string, string | undefined> = process.env): boolean {
  return env.RERUNIX_CHAT === "1";
}

/** Rerunix's own folder for chat: its record is kept inside, in .rerunix/. */
export function chatRoot(home = os.homedir()): string {
  return path.join(home, ".rerunix");
}

/** Claude Desktop's own folder on this platform. */
export function desktopDir(home = os.homedir(), platform = process.platform, env: Record<string, string | undefined> = process.env): string {
  if (platform === "darwin") return path.join(home, "Library", "Application Support", "Claude");
  if (platform === "win32") return path.join(env.APPDATA || path.join(home, "AppData", "Roaming"), "Claude");
  return path.join(env.XDG_CONFIG_HOME || path.join(home, ".config"), "Claude");
}

/** The folders where Claude Desktop keeps the skills of the person's account: skills-plugin/<org>/<account>/skills. */
export function desktopSkillDirs(dir = desktopDir()): string[] {
  const base = path.join(dir, "local-agent-mode-sessions", "skills-plugin");
  const sub = (d: string) => {
    try {
      return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => path.join(d, e.name));
    } catch {
      return [];
    }
  };
  return sub(base)
    .flatMap(sub)
    .map((d) => path.join(d, "skills"))
    .filter((d) => fs.existsSync(d));
}

/** True when the folder looks like a project: a repo, or one with its own Claude folder. The home folder and the disk's root never are. */
export function isProject(dir: string, home = os.homedir()): boolean {
  const d = path.resolve(dir);
  if (d === path.resolve(home) || d === path.parse(d).root) return false;
  return [".git", ".claude"].some((f) => fs.existsSync(path.join(d, f)));
}

/**
 * Makes Rerunix's chat folder ready: adds each Claude Desktop skills folder as a source once, and reads the skills
 * when nothing has been read yet, so the first answer already has them. Returns the folder.
 */
export function prepareChatHome(root = chatRoot(), skillDirs = desktopSkillDirs()): string {
  fs.mkdirSync(root, { recursive: true });
  const have = new Set(readConfig(root).sources.map((s) => path.resolve(root, s.path)));
  for (const d of skillDirs) if (!have.has(path.resolve(d))) addSource({ path: d, label: CLAUDE_SKILLS_LABEL }, root);
  // Read every time it starts, so skills added or changed in Claude show at once. It reads files only.
  writeScan(scan(root), root);
  return root;
}

/**
 * The folder Rerunix answers about. RERUNIX_ROOT wins; a project folder (Claude Code) is read as it is; anywhere else,
 * as when Claude Desktop starts the connector, it is Rerunix's own chat folder.
 */
export function answerRoot(cwd = process.cwd(), env: Record<string, string | undefined> = process.env): { root: string; chat: boolean } {
  if (env.RERUNIX_ROOT) return { root: path.resolve(env.RERUNIX_ROOT), chat: false };
  if (isProject(cwd)) return { root: cwd, chat: false };
  return { root: prepareChatHome(), chat: true };
}
