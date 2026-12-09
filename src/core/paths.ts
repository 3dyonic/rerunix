/** Where Rerunix reads and writes. It only ever writes inside <repo>/.rerunix/. */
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

/** The reverse of pretty: a path as the file system needs it. Scan results keep the ~ form (RER-89). */
export function absolute(p: string): string {
  const home = process.env.HOME;
  if (home && (p === "~" || p.startsWith("~/"))) return path.join(home, p.slice(1));
  return p;
}
