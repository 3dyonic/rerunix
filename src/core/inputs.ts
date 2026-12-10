/**
 * What a skill needs before it can start: each item of its inputs part, with its line, whether it is
 * optional, whether it is a file, and whether the skill says what it does when an input is missing. Also
 * the arguments it takes, from its front matter or the $ARGUMENTS words in its body. Fixed rules only.
 */
import { frontMatterBlock } from "./anatomy";
import { partsOf } from "./parts";

export interface SkillInput {
  line: number;
  /** The input's name: its bold label, the words before a colon, or its first words. */
  label: string;
  /** Marked optional, or needed only "if" something holds. */
  optional: boolean;
  /** It names a file, a link, a screenshot or a path. */
  file: boolean;
}

export interface SkillInputs {
  /** The inputs part was found. */
  found: boolean;
  items: SkillInput[];
  /** Lines in the inputs part that say what happens when an input is missing. */
  fallback: number[];
  /** What the skill takes after its name: the argument-hint, the named arguments, or $ARGUMENTS in its body. */
  arguments: { hint?: string; names: string[]; usedInBody: boolean };
}

const ITEM = /^( {0,1})(?:[-*+]|\d+[.)])\s+(.*)$/;
const OPTIONAL = /\boptional(?:ly)?\b|,\s*if (?:you|the|this|it|they|there|any|one)\b|\bif (?:you have|available|any|there is one)\b|\bnice to have\b/i;
const FILE = /`[^`]*[./][^`]*`|\b(?:files?|documents?|spreadsheets?|screenshots?|images?|urls?|links?|pdfs?|csv|repo(?:sitory)?|folder|transcripts?)\b/i;
const FALLBACK = /\b(?:if (?:you have |there (?:is|are) )?(?:none|no |nothing)|without (?:it|one|them|this|these)|if (?:it|any|one) is missing|when (?:it|one|any) is missing|if you (?:don't|do not|did not|didn't)(?: have)?|i (?:will )?ask (?:for|you)|ask the user for)\b/i;

function labelOf(text: string): string {
  const t = text.trim();
  const bold = t.match(/^\*\*([^*]+?)\*\*/) ?? t.match(/^__([^_]+?)__/);
  if (bold) return bold[1].replace(/[:.]\s*$/, "").trim();
  const plain = t.replace(/[*_`]/g, "");
  const colon = plain.match(/^([^:.;]{2,60}):/);
  if (colon) return colon[1].trim();
  const words = plain.split(/\s+/);
  return words.slice(0, 8).join(" ").replace(/[,.;:]$/, "") + (words.length > 8 ? " …" : "");
}

export function skillInputs(markdown: string): SkillInputs {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const fm = frontMatterBlock(lines).data;
  const part = partsOf(markdown).find((p) => p.name === "inputs")!;
  const items: SkillInput[] = [];
  const fallback: number[] = [];
  for (const span of part.spans) {
    let fence = false;
    for (let n = span.start + 1; n <= span.end; n++) {
      const l = lines[n - 1];
      if (/^\s*(?:```|~~~)/.test(l)) {
        fence = !fence;
        continue;
      }
      if (fence || /^#{1,6}\s/.test(l)) continue;
      if (FALLBACK.test(l)) fallback.push(n);
      const m = l.match(ITEM);
      if (!m) continue;
      items.push({ line: n, label: labelOf(m[2]), optional: OPTIONAL.test(m[2]), file: FILE.test(m[2]) });
    }
  }
  // Unquoted, "argument-hint: [screen]" reads as a list; it is the same hint.
  const h = fm["argument-hint"];
  const hint = typeof h === "string" ? h.trim() || undefined : Array.isArray(h) ? `[${h.map(String).join(", ")}]` : undefined;
  const raw = fm.arguments;
  const names = (Array.isArray(raw) ? raw.map(String) : typeof raw === "string" ? raw.split(/\s+/) : []).map((s) => s.trim()).filter(Boolean);
  const body = lines.slice(frontMatterBlock(lines).end).join("\n");
  const usedInBody = /\$ARGUMENTS\b|\$\{?ARGUMENTS\}?|\$[1-9]\b/.test(body);
  return { found: part.found, items, fallback, arguments: { ...(hint ? { hint } : {}), names, usedInBody } };
}
