/**
 * The checks a skill brings in its own folder, found by file name and place, and never run.
 *
 * - check script: a script named check…, validate…, verify… or lint….
 * - eval cases: a data or text file in an evals/ folder, or one with "eval" or "evals" as a word in its name.
 * - script test: a test file for the skill's own scripts (test_x.py, x_test.py, x.test.mjs, x.spec.ts).
 * - output shape: a JSON schema (x.schema.json).
 *
 * A file under an examples or templates folder is something to copy, not a check of this skill.
 */
import fs from "node:fs";
import path from "node:path";

export type OwnCheckKind = "check script" | "eval cases" | "script test" | "output shape";

export interface OwnCheck {
  kind: OwnCheckKind;
  /** The path inside the skill folder. */
  path: string;
  /** SKILL.md names the file, by its path or its file name, so Claude is pointed at it. */
  named: boolean;
}

const SKIP_DIR = /^(?:node_modules|\.git|__pycache__|examples?|templates?|code_templates)$/i;
const TEST = /^test_.+\.py$|_test\.(?:py|go)$|\.(?:test|spec)\.[mc]?[jt]sx?$/i;
const CHECK = /^(?:check|validate|verify|lint)(?:[-_.][\w.-]*)?\.(?:py|sh|mjs|cjs|js|ts)$/i;
const CASES_DATA = /\.(?:json|jsonl|ya?ml|md|csv|txt)$/i;
const CASES_NAME = /(?:^|[^a-z])evals?(?:[^a-z]|$)/i;

/** What kind of check the file is, from its name and the folders it sits in, or null. */
export function ownCheckKind(rel: string): OwnCheckKind | null {
  const parts = rel.split("/");
  const name = parts[parts.length - 1];
  if (parts.slice(0, -1).some((d) => SKIP_DIR.test(d))) return null;
  if (TEST.test(name)) return "script test";
  if (CHECK.test(name)) return "check script";
  if (/\.schema\.json$/i.test(name)) return "output shape";
  if (CASES_DATA.test(name) && (CASES_NAME.test(name) || parts.slice(0, -1).some((d) => /^evals?$/i.test(d)))) return "eval cases";
  return null;
}

/** Every check the skill folder brings, sorted by kind and path. */
export function ownChecks(dir: string, skillMd: string): OwnCheck[] {
  const out: OwnCheck[] = [];
  const names = new Map<string, number>();
  const walk = (d: string, rel: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!SKIP_DIR.test(e.name)) walk(path.join(d, e.name), r);
        continue;
      }
      names.set(e.name, (names.get(e.name) ?? 0) + 1);
      const kind = ownCheckKind(r);
      if (kind) out.push({ kind, path: r, named: false });
    }
  };
  walk(dir, "");
  // Named by its path, or by its bare file name when no other file in the folder shares that name.
  for (const c of out) {
    const name = path.basename(c.path);
    c.named = skillMd.includes(c.path) || (names.get(name) === 1 && skillMd.includes(name));
  }
  const order: OwnCheckKind[] = ["check script", "eval cases", "script test", "output shape"];
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.path.localeCompare(b.path));
}

/** One plain line for the check output, or null when the skill brings none. */
export function ownChecksLine(checks: OwnCheck[]): string | null {
  if (!checks.length) return null;
  const of = (k: OwnCheckKind) => checks.filter((c) => c.kind === k);
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  const parts: string[] = [];
  const told = of("check script").filter((c) => c.named);
  const loose = of("check script").filter((c) => !c.named);
  if (told.length) parts.push(`${n(told.length, "check script", "check scripts")} it tells Claude to run (${told.map((c) => c.path).join(", ")})`);
  if (loose.length) parts.push(`${n(loose.length, "check script", "check scripts")} SKILL.md never names (${loose.map((c) => c.path).join(", ")})`);
  if (of("eval cases").length) parts.push(`${n(of("eval cases").length, "file", "files")} of eval cases (${of("eval cases").map((c) => c.path).join(", ")})`);
  if (of("script test").length) parts.push(`${n(of("script test").length, "test", "tests")} of its own scripts`);
  if (of("output shape").length) parts.push(`${n(of("output shape").length, "output shape", "output shapes")} (${of("output shape").map((c) => c.path).join(", ")})`);
  return `Brings its own checks: ${parts.join("; ")}. Rerunix lists them and does not run them.`;
}
