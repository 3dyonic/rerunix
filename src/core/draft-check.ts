/**
 * Checks a drafted answer against the Rerunix answers it came from: every number in the draft must be in
 * one of them, so no count is made up. A fixed rule does it. No model, no sessions, nothing written.
 * The Rerunix skill ships the same rule as scripts/check-draft.mjs; a test keeps the two the same.
 */

/** Numbers as a person writes them: 12, 1,453, 3.5. Commas in thousands are dropped. */
export function numbersIn(text: string): string[] {
  return [...String(text).matchAll(/(?<![\w.])\d{1,3}(?:,\d{3})+(?:\.\d+)?|(?<![\w.])\d+(?:\.\d+)?/g)].map((m) => m[0].replace(/,/g, ""));
}

/** Every number anywhere in the answers, and the length of every list, as strings. */
export function numbersFrom(values: unknown[]): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown): void => {
    if (typeof v === "number") out.add(String(v));
    else if (typeof v === "string") for (const n of numbersIn(v)) out.add(n);
    else if (Array.isArray(v)) {
      out.add(String(v.length));
      v.forEach(walk);
    } else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  values.forEach(walk);
  return out;
}

export interface AnswerCheck {
  ok: boolean;
  /** Numbers in the draft that no answer holds, in the order they first appear. */
  unknown: string[];
  checked: number;
}

export function checkAnswer(draft: string, answers: unknown[]): AnswerCheck {
  const known = numbersFrom(answers);
  const all = [...new Set(numbersIn(draft))];
  const unknown = all.filter((n) => !known.has(n));
  return { ok: unknown.length === 0, unknown, checked: all.length };
}
