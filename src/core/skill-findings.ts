/**
 * Skill-only findings (RER-114): what the SKILL.md itself shows, with no sessions. Each finding
 * comes from a fixed rule on the anatomy. They describe the file. They are never a score and never
 * say the skill is bad.
 */
import fs from "node:fs";
import path from "node:path";
import { readAnatomy, skillFolderFiles, type AnatomyRecord } from "./anatomy";

/** Words by which a line claims control. One fixed list. */
export const CLAIM_WORDS = ["always enforced", "enforced", "is blocked", "blocked", "must", "guaranteed", "mandatory", "required"];
const CLAIM = new RegExp(`\\b(?:${CLAIM_WORDS.join("|")})\\b`, "i");

/** Claude Code puts back only about this much of a skill after a compaction. */
export const KEPT_TOKENS = 5000;
/** The same rough measure the scan uses: four characters to a token. */
const CHARS_PER_TOKEN = 4;

/** The line without its quoted examples: a claim word inside quotes is an example, not a claim. */
const unquoted = (text: string) => text.replace(/"[^"\n]*"|“[^”\n]*”|`[^`\n]*`/g, " ");

export interface LineRef {
  lineId: string;
  n: number;
  text: string;
}

export interface SkillFindings {
  skillId: string;
  skillHash: string;
  instructionLines: number;
  /** Lines that say they are enforced, held by words only: no script, no tool. */
  claimsControl: (LineRef & { word: string })[];
  /** Lines that name a file that is not in the skill folder. */
  missingFiles: (LineRef & { files: string[] })[];
  /** How many instruction lines are held by words only. */
  wordsOnly: number;
  /** Rough size of the file, and the instruction lines past the first 5,000 tokens. */
  tokens: number;
  pastKeptPart: LineRef[];
}

export function skillFindings(skillId: string, markdown: string, files: string[] = []): SkillFindings {
  const a: AnatomyRecord = readAnatomy({ skillId, markdown, files });
  const judged = a.lines.filter((l) => l.kind !== "unsorted");
  const ref = (l: (typeof judged)[number]): LineRef => ({ lineId: l.id, n: l.n, text: l.text.split("\n")[0] });

  // The character each source line starts at, to find the lines past the kept part.
  const starts: number[] = [];
  let at = 0;
  for (const row of markdown.split("\n")) {
    starts.push(at);
    at += row.length + 1;
  }
  const limit = KEPT_TOKENS * CHARS_PER_TOKEN;

  return {
    skillId,
    skillHash: a.skillHash,
    instructionLines: a.instructionLines,
    claimsControl: judged
      .filter((l) => l.heldBy === "words" && l.kind !== "when" && CLAIM.test(unquoted(l.text)))
      .map((l) => ({ ...ref(l), word: unquoted(l.text).match(CLAIM)![0].toLowerCase() })),
    missingFiles: judged.filter((l) => l.missingFiles.length).map((l) => ({ ...ref(l), files: l.missingFiles })),
    wordsOnly: a.heldBy.words,
    tokens: Math.round(markdown.length / CHARS_PER_TOKEN),
    pastKeptPart: judged.filter((l) => (starts[l.n - 1] ?? 0) >= limit).map(ref),
  };
}

export function skillFindingsOfFile(skillId: string, skillMdPath: string): SkillFindings {
  return skillFindings(skillId, fs.readFileSync(skillMdPath, "utf8"), skillFolderFiles(path.dirname(skillMdPath)));
}

const short = (t: string) => (t.length > 96 ? t.slice(0, 95) + "…" : t);

/** The findings in plain words, for the command line. */
export function skillFindingsText(f: SkillFindings): string {
  const out = [`${f.skillId} · what the file itself shows · ${f.instructionLines} instruction lines`, ""];
  out.push(`Held by words only: ${f.wordsOnly} of ${f.instructionLines} lines. Nothing but the words makes Claude follow them.`);
  out.push("", `Says it is enforced, and nothing enforces it: ${f.claimsControl.length} ${f.claimsControl.length === 1 ? "line" : "lines"}`);
  for (const l of f.claimsControl) out.push(`  line ${l.n} ("${l.word}")  ${short(l.text)}`);
  out.push("", `Names a file that is not in the skill folder: ${f.missingFiles.length} ${f.missingFiles.length === 1 ? "line" : "lines"}`);
  for (const l of f.missingFiles) out.push(`  line ${l.n} (${l.files.join(", ")})  ${short(l.text)}`);
  out.push(
    "",
    f.pastKeptPart.length
      ? `Past the first ${KEPT_TOKENS.toLocaleString("en-US")} tokens: ${f.pastKeptPart.length} lines, from line ${f.pastKeptPart[0].n}. After a compaction Claude Code puts back only the first part of a skill, so these can be lost.`
      : `About ${f.tokens.toLocaleString("en-US")} tokens: the whole file fits in the part Claude Code puts back after a compaction.`,
    "",
    "These describe the file. They are not a score, and they do not say the skill is bad.",
  );
  return out.join("\n");
}
