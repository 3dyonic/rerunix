/** Where Rerunix reads and writes. It only ever writes inside <repo>/.rerunix/. */
import fs from "node:fs";
import path from "node:path";

export function repoRoot(): string {
  return path.resolve(process.env.RERUNIX_ROOT || process.cwd());
}

export function rerunixDir(root = repoRoot()): string {
  return path.join(root, ".rerunix");
}

export function scanFile(root = repoRoot()): string {
  return path.join(rerunixDir(root), "scan.json");
}

export function configFile(root = repoRoot()): string {
  return path.join(rerunixDir(root), "config.json");
}

/** Shows a path the way a person reads it: ~ for the home folder. */
export function pretty(p: string): string {
  const home = process.env.HOME;
  return home && p.startsWith(home) ? "~" + p.slice(home.length) : p;
}

/** The reverse of pretty: a path as the file system needs it. Scan results keep the ~ form. */
export function absolute(p: string): string {
  const home = process.env.HOME;
  if (home && (p === "~" || p.startsWith("~/"))) return path.join(home, p.slice(1));
  return p;
}

/** SKILL.md path from a scan result: absolute on disk, including paths stored relative to the repo. */
export function resolveSkillPath(p: string, root = repoRoot()): string {
  const abs = absolute(p);
  return path.isAbsolute(abs) ? abs : path.join(root, abs);
}

/**
 * Makes .rerunix/ and keeps it out of git: the folder gets its own .gitignore, so nothing Rerunix
 * writes shows up in the person's "git status".
 */
export function ensureRerunixDir(root = repoRoot()): string {
  const dir = rerunixDir(root);
  fs.mkdirSync(dir, { recursive: true });
  const ignore = path.join(dir, ".gitignore");
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "# Written by Rerunix. Everything in this folder is local to this machine.\n*\n");
  return dir;
}
