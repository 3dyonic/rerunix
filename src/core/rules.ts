/**
 * A skill's rules: every instruction that forbids or requires, with its line number, the word that makes
 * it a rule, whether it sits in a rules section, and what holds it (a script, a tool, a template, or words
 * only). Read from the anatomy, so the two never disagree. Fixed word lists only.
 */
import type { AnatomyRecord, Hold } from "./anatomy";
import { partsOf } from "./parts";

export type Strength = "forbids" | "requires" | "advises";

export interface Rule {
  line: number;
  /** The word or phrase that makes it a rule, lower case: "never", "must", "do not", "always". */
  word: string;
  strength: Strength;
  /** It sits inside the skill's rules part (a rules heading and the headings nested under it). */
  inRules: boolean;
  heldBy: Hold;
  /** The sentence that holds the rule word. */
  text: string;
}

/** First match wins, so "must not" is read before "must". */
const WORDS: [RegExp, Strength][] = [
  // "Do not" and "don't" forbid only where they open an instruction: at the start of a clause, or after
  // you, I, we or Claude. "Certain models do not support it" and "you don't have to" describe.
  [/\b(?:must not|must never|should never|shall not|never|avoid|forbidden|not allowed)\b|(?:(?<=^|[.;:!?—–(]\s{0,3}|-\s{1,3}|\*\*\s{0,1})|(?<=\b(?:you|i|we|claude|and|or|then|but)\s+))(?:do not|don['’]t)\b(?!\s+(?:have|need) to)/i, "forbids"],
  [/\b(?:must|always|shall|make sure|ensure|mandatory|only ever)\b/i, "requires"],
  [/\b(?:should|prefer)\b/i, "advises"],
];

/** The rule word of a line, if it has one. Text in code spans and quotes is not read, so a quoted "never" is not a rule. */
export function ruleWord(text: string): { word: string; strength: Strength } | undefined {
  // A ❌ item is something not to do, a ✅ item something to do: "❌ Use HTTP instead of HTTPS".
  const mark = text.trim().match(/^(❌|✗|✘|🚫|⛔|👎|✅|✓|✔|👍)/u);
  if (mark) return { word: mark[1], strength: /^(?:❌|✗|✘|🚫|⛔|👎)/u.test(mark[1]) ? "forbids" : "requires" };
  const plain = text.replace(/`[^`]*`/g, " ").replace(/"[^"]*"|“[^”]*”/g, " ");
  for (const [re, strength] of WORDS) {
    const m = plain.match(re);
    if (m) return { word: m[0].toLowerCase().replace(/’/g, "'"), strength };
  }
  return undefined;
}

/** The sentence of a text that holds its rule word, so a long paragraph is not reported whole. */
function sentenceWith(text: string, word: string): string {
  const parts = text.split(/(?<=[.!?])\s+(?=[A-Z*"“(])/);
  const re = new RegExp(`\\b${word.replace(/'/g, "['’]")}\\b`, "i");
  return (parts.find((s) => re.test(s.replace(/`[^`]*`/g, " ").replace(/"[^"]*"|“[^”]*”/g, " "))) ?? text).trim();
}

/** Every "never", "always" and "must" line of a skill, in line order. Table rows are left out: a cell describes, it does not instruct. */
export function skillRules(a: AnatomyRecord, markdown: string): Rule[] {
  const spans = partsOf(markdown).find((p) => p.name === "rules")!.spans;
  const out: Rule[] = [];
  for (const e of a.lines) {
    if (/^\s*\|/.test(e.text)) continue;
    const w = ruleWord(e.text);
    if (!w) continue;
    out.push({ line: e.n, word: w.word, strength: w.strength, inRules: spans.some((s) => e.n >= s.start && e.n <= s.end), heldBy: e.heldBy, text: sentenceWith(e.text, w.word) });
  }
  return out;
}
