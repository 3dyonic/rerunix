/**
 * Marks the words in one output that the other output doesn't have, so the compare sheet can
 * show what the skill changed. Plain word sets, no model: the same two lines always mark the same.
 * A run is marked when it has 2 or more new words, or one new word of 5 or more letters,
 * so small words like "an" don't light up on their own. When more than 6 in 10 words are new,
 * the whole line is different and nothing is marked: underlining all of it would say nothing.
 */
export type Part = { text: string; changed: boolean };

const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}@]/gu, "");

export function changedParts(text: string, other: string): Part[] {
  const seen = new Set(other.split(/\s+/).map(norm).filter(Boolean));
  const tokens = text.split(/(\s+)/);
  const isNew = tokens.map((t) => !/^\s*$/.test(t) && norm(t) !== "" && !seen.has(norm(t)));
  const words = tokens.filter((t) => norm(t) !== "").length;
  const fresh = isNew.filter(Boolean).length;
  if (words === 0 || fresh / words > 0.6) return [{ text, changed: false }];
  const parts: Part[] = [];
  let i = 0;
  while (i < tokens.length) {
    if (!isNew[i]) {
      parts.push({ text: tokens[i], changed: false });
      i++;
      continue;
    }
    // Grow the run across spaces while the next word is new too.
    let j = i;
    let words = 0;
    while (j < tokens.length && (isNew[j] || (/^\s+$/.test(tokens[j]) && isNew[j + 1]))) {
      if (isNew[j]) words++;
      j++;
    }
    const run = tokens.slice(i, j).join("");
    const mark = words >= 2 || norm(run).length >= 5;
    parts.push({ text: run, changed: mark });
    i = j;
  }
  // Join neighbours with the same state so the markup stays small.
  return parts.reduce<Part[]>((acc, p) => {
    const last = acc[acc.length - 1];
    if (last && last.changed === p.changed) last.text += p.text;
    else acc.push({ ...p });
    return acc;
  }, []);
}
