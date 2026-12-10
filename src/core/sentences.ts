/**
 * Reads how an English sentence opens, to catch one that clearly does not open with a command verb:
 * "Added a field", "Adding a field", "The field", "Fixes the field". The reading is done by a tagger
 * with a fixed word list, with no model. It knows English only. It cannot tell every command from
 * every name ("Close", "Email address"), so it only flags the clear cases and a test built on it is a proxy.
 */
import nlp from "compromise";

/** The exact tagger version. Part of every test pack hash: an upgrade makes a new pack. */
export const SENTENCE_READER = "compromise@14.21.0";

/** The first sentence of a text, without list marks, quotes or a "type(scope):" lead. */
export function firstSentence(text: string): string {
  const line = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
  return line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "").replace(/^[a-z]+(?:\([^)]*\))?!?:\s+/, "").replace(/^["'“‘`]+/, "").trim();
}

/**
 * True when the sentence clearly does not open with a command verb: its first word is in the past tense,
 * an -ing form, a word such as "the" or "your", or a verb with an s ("Fixes").
 */
export function clearlyNotCommand(text: string): boolean {
  const sentence = firstSentence(text);
  if (!sentence) return false;
  const first = nlp(sentence).terms().first();
  if (!first.found) return false;
  if (first.has("(#PastTense|#Gerund|#Determiner|#Pronoun|#Possessive)")) return true;
  const word = sentence.split(/\s+/)[0];
  return first.has("#PresentTense") && !first.has("#Infinitive") && !first.has("#Imperative") && /s$/i.test(word);
}

/** Words for the things an output is made of. A line about "every item" is about all of them. */
const ITEMS = "(?:items?|lines?|entr(?:y|ies)|bullets?|steps?|messages?|titles?|headings?|sentences?|strings?|rows?|subjects?|summar(?:y|ies))";
const SUBJECT = new RegExp(`\\b(?:every|each|all)\\s+(?:\\w+\\s+)?${ITEMS}\\b`, "i");
const ASK = /\b(?:starts?|begins?|opens?|leads?)\s+(?:\w+\s+){0,3}?with\s+an?\s+(?:(?:action|strong|command|imperative|active)\s+)?verb\b|\b(?:in|uses?|written in)\s+(?:the\s+)?imperative(?:\s+(?:mood|form|voice))?\b/i;

/**
 * True when a line asks every item to open with a command verb, from fixed sentence patterns:
 * "Every commit message starts with a verb", "Start each bullet with an action verb", "All titles are in the imperative".
 * A line about one kind of thing only ("Buttons start with a verb") gets no test: the items of an output do not say their kind.
 */
export function asksCommandFirst(line: string): boolean {
  const plain = line.replace(/"[^"\n]*"|“[^”\n]*”|`[^`\n]*`/g, " ");
  const ask = plain.match(ASK);
  if (!ask || ask.index === undefined || !SUBJECT.test(plain)) return false;
  // "never starts with a verb" asks for the opposite, which no kind checks.
  return !/\b(?:never|not|no|don't|do not|avoid|without)\b[^.;]*$/i.test(plain.slice(0, ask.index));
}
