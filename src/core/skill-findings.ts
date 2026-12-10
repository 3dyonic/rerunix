/**
 * Skill-only findings: what the SKILL.md itself shows, with no sessions. Each finding
 * comes from a fixed rule on the anatomy. They describe the file. They are never a score and never
 * say the skill is bad.
 */
import fs from "node:fs";
import path from "node:path";
import { readAnatomy, skillFolderFiles, type AnatomyRecord } from "./anatomy";

/** Words by which a line claims control. One fixed list. */
export const CLAIM_WORDS = ["always enforced", "enforced", "is blocked", "blocked", "must", "guaranteed", "mandatory", "required"];
const CLAIM = new RegExp(`\\b(?:${CLAIM_WORDS.join("|")})\\b`, "i");

/**
 * After a compaction Claude Code puts a skill back as one text of at most this many characters: a header
 * line naming the skill's folder, the body (front matter removed, leading blank lines dropped), and, when
 * the body does not fit, a marker saying it was cut. Measured on real session logs: this rule gave the
 * kept text exactly, for every skill put back.
 */
export const PUT_BACK_CHARS = 20000;
export const CUT_MARKER = "\n\n[... skill content truncated for compaction; use Read on the skill path if you need the full text]";
export const putBackHeader = (dir: string) => `Base directory for this skill: ${dir}\n\n`;
/** How many characters of a skill's body survive a compaction, for a skill in this folder. */
export const keptBodyChars = (dir: string) => PUT_BACK_CHARS - putBackHeader(dir).length - CUT_MARKER.length;

/** Where the body starts in the file, as Claude Code reads it: after the front matter, leading blank lines dropped. */
export function bodyStart(markdown: string): number {
  const fm = markdown.match(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/);
  let at = fm ? fm[0].length : 0;
  while (at < markdown.length && /\s/.test(markdown[at])) at += 1;
  return at;
}

/**
 * Characters to a token in what Claude Code loads, for an estimate when no load was measured. Measured on
 * real loads of large skills: 2.5 to 2.8 characters per token (markdown with code). The lower end is used,
 * so the estimate leans high rather than low.
 */
export const CHARS_PER_TOKEN = 2.5;
/**
 * What Claude Code puts in the conversation when it loads a skill: the header naming its folder, then the body
 * with leading blank lines dropped. Unlike a compaction put-back, a load keeps the file's trailing newline.
 */
export const loadedChars = (markdown: string, dir: string) => putBackHeader(dir).length + Math.max(0, markdown.length - bodyStart(markdown));
export const estimateTokens = (chars: number) => Math.round(chars / CHARS_PER_TOKEN);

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
  /** About how many tokens a load of the skill costs: an estimate from its characters. */
  tokens: number;
  /** Characters in the body, and how many of them Claude Code keeps after a compaction. */
  bodyChars: number;
  keptChars: number;
  /** Instruction lines that start past the kept part. */
  pastKeptPart: LineRef[];
}

export function skillFindings(skillId: string, markdown: string, files: string[] = [], dir = ""): SkillFindings {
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
  const start = bodyStart(markdown);
  const bodyChars = markdown.trimEnd().length - start;
  const keptChars = keptBodyChars(dir);
  const limit = start + keptChars;

  return {
    skillId,
    skillHash: a.skillHash,
    instructionLines: a.instructionLines,
    claimsControl: judged
      .filter((l) => l.heldBy === "words" && l.kind !== "when" && CLAIM.test(unquoted(l.text)))
      .map((l) => ({ ...ref(l), word: unquoted(l.text).match(CLAIM)![0].toLowerCase() })),
    missingFiles: judged.filter((l) => l.missingFiles.length).map((l) => ({ ...ref(l), files: l.missingFiles })),
    wordsOnly: a.heldBy.words,
    tokens: estimateTokens(loadedChars(markdown, dir)),
    bodyChars: Math.max(0, bodyChars),
    keptChars,
    pastKeptPart: judged.filter((l) => (starts[l.n - 1] ?? 0) >= limit).map(ref),
  };
}

export function skillFindingsOfFile(skillId: string, skillMdPath: string): SkillFindings {
  return skillFindings(skillId, fs.readFileSync(skillMdPath, "utf8"), skillFolderFiles(path.dirname(skillMdPath)), path.dirname(path.resolve(skillMdPath)));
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
      ? `Past the part Claude Code keeps after a compaction: ${f.pastKeptPart.length} lines, from line ${f.pastKeptPart[0].n}. It keeps the first ${f.keptChars.toLocaleString("en-US")} characters of the body, and this body has ${f.bodyChars.toLocaleString("en-US")}.`
      : `The body has ${f.bodyChars.toLocaleString("en-US")} characters: all of it fits in the ${f.keptChars.toLocaleString("en-US")} Claude Code keeps after a compaction.`,
    "",
    "These describe the file. They are not a score, and they do not say the skill is bad.",
  );
  return out.join("\n");
}
