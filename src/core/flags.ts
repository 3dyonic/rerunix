/**
 * Lines the person flagged from a chat card, kept in .rerunix/flags.json. A flag is one record: the skill, the line
 * and the time. It holds no part of what the person typed. Flagging a line that is already flagged adds nothing.
 */
import fs from "node:fs";
import path from "node:path";
import { ensureRerunixDir, rerunixDir, repoRoot } from "./paths";

export interface LineFlag {
  skill: string;
  /** The line's id, as the line pages use it. */
  line: string;
  /** The line number in SKILL.md when it was flagged, and its words, so the flag still reads if the line moves. */
  n: number;
  text: string;
  at: string;
}

const file = (root: string) => path.join(rerunixDir(root), "flags.json");

export function readFlags(root = repoRoot()): LineFlag[] {
  try {
    const j = JSON.parse(fs.readFileSync(file(root), "utf8")) as unknown;
    return Array.isArray(j) ? (j as LineFlag[]).filter((f) => f && typeof f.skill === "string" && typeof f.line === "string") : [];
  } catch {
    return [];
  }
}

export function flagOf(skill: string, line: string, root = repoRoot()): LineFlag | null {
  return readFlags(root).find((f) => f.skill === skill && f.line === line) ?? null;
}

/** Flags a line and returns its record. A line already flagged keeps its first record. */
export function flagLine(f: Omit<LineFlag, "at">, root = repoRoot(), now = new Date()): LineFlag {
  const all = readFlags(root);
  const had = all.find((x) => x.skill === f.skill && x.line === f.line);
  if (had) return had;
  const rec: LineFlag = { skill: f.skill, line: f.line, n: f.n, text: f.text, at: now.toISOString() };
  ensureRerunixDir(root);
  fs.writeFileSync(file(root), JSON.stringify([...all, rec], null, 2) + "\n");
  return rec;
}
