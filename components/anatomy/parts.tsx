import { Badge } from "@ds/badge";
import type { HeldBy } from "@/src/api/schema";

export const HELD: Record<HeldBy, { word: string; means: string }> = {
  script: { word: "Names a script", means: "The line names a file in the skill folder. Only a session shows whether it ran" },
  tool: { word: "Tool", means: "Claude must call a named tool, and the tool's answer decides" },
  template: { word: "Template", means: "A fixed shape the output must fill. Nothing checks it here" },
  words: { word: "Words only", means: "A sentence Claude may follow or skip" },
};

/** Neutral on purpose: what holds a line is a fact about the file, never a score. */
export function HeldBadge({ by }: { by: HeldBy }) {
  return <Badge tone="neutral">{HELD[by].word}</Badge>;
}

export const MEANING = {
  "makes-difference": "The skill makes the difference",
  "kept-anyway": "Kept without the skill too. Proves nothing about the skill",
  "does-not-apply": "Does not apply here",
  "no-script": "No script can tell. It is on your rating list",
} as const;
