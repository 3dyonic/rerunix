/**
 * A skill's done check: what must be true before it says it is done. Each criterion of its done-check part
 * (and any "Done when …" line elsewhere), with its line and what it names that a fixed rule could check:
 * a number, a part of the skill's own template, a file or command, or a script or tool that holds it. A
 * criterion that names none of these is judgment only. Read from the anatomy, so examples stay out.
 */
import type { AnatomyRecord } from "./anatomy";
import { partsOf } from "./parts";
import type { TemplateShape } from "./template";

export type Checkable = "number" | "template" | "file or command" | "script or tool";

export interface DoneCriterion {
  line: number;
  text: string;
  /** What it names that a fixed rule could check. Empty: judgment only. */
  checkable: Checkable[];
  /** It sits in the done-check part, or is a "Done when …" line elsewhere. */
  inPart: boolean;
}

/** A line outside the done-check part that still says when the skill is done. */
const DONE_LINE = /^(?:you(?:'re| are) done when|done when|it is done when|finish(?:ed)? when|before (?:you )?(?:say|report|declare|call it|claim)(?:ing)? (?:it(?:'s| is) )?(?:done|complete|finished))\b/i;
/** A count or a limit: "44px", "3:1", "under 30 characters", "two to four options". */
const NUMBER = /(?<![\w.])\d+(?:[.,:]\d+)?|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|zero)\b/i;
const FILE_OR_COMMAND = /`[^`]*(?:[./][A-Za-z0-9]|\s)[^`]*`|`[a-z][\w-]*`/;

const norm = (s: string) => s.toLowerCase().replace(/[*_`[\]{}<>]/g, " ").replace(/\s+/g, " ").trim();

/** Every criterion of a skill's done check, in line order. */
export function doneCheck(a: AnatomyRecord, markdown: string, templates: TemplateShape[] = []): DoneCriterion[] {
  const spans = partsOf(markdown).find((p) => p.name === "done check")!.spans;
  // Names in the skill's own templates that a criterion may point at, three letters or longer.
  const names = [...new Set(templates.flatMap((t) => [...t.headings, ...t.tables.flatMap((x) => x.columns), ...t.fields]).map(norm).filter((n) => n.length >= 3 && !/^\d+$/.test(n)))];
  const out: DoneCriterion[] = [];
  const seen = new Set<string>();
  for (const e of a.lines) {
    const inPart = spans.some((s) => e.n > s.start && e.n <= s.end);
    if (!inPart && !DONE_LINE.test(e.text.trim())) continue;
    const key = `${e.n}:${e.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const checkable: Checkable[] = [];
    if (NUMBER.test(e.text.replace(/`[^`]*`/g, " "))) checkable.push("number");
    const t = ` ${norm(e.text)} `;
    if (names.some((n) => t.includes(` ${n} `))) checkable.push("template");
    if (FILE_OR_COMMAND.test(e.text) || e.commands.length || e.missingFiles.length) checkable.push("file or command");
    if (e.heldBy === "script" || e.heldBy === "tool") checkable.push("script or tool");
    out.push({ line: e.n, text: e.text, checkable, inPart });
  }
  return out;
}
