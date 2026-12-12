/**
 * The Promises tab in a real repo: the same tests `rerunix check` counts, made from the skill's own words.
 * Each line with a proven test is tested by a script; every other line that asks for a result goes to the
 * person's rating list, with why no script can judge it.
 */
import type { Promise_, Promises } from "../api/schema";
import { anatomyOfFile } from "./anatomy";
import type { Snapshot } from "./data";
import { coverageLine, KIND_LABEL, makeTests, promiseCoverage } from "./line-tests";
import { absolute } from "./paths";

export type PromisesView = { promises: Promises; coverage: string } | { notChecked: string };

/** Reads one SKILL.md and turns its test pack into the tab's two lists, with the line `rerunix check` prints. */
export function promisesOfFile(skillId: string, file: string, version: string): { promises: Promises; coverage: string } {
  const anatomy = anatomyOfFile(skillId, file);
  const pack = makeTests(anatomy);
  const section = new Map(anatomy.lines.map((l) => [l.id, l.section]));
  const items: Promise_[] = [];
  const seen = new Set<string>();
  for (const t of [...pack.tests].sort((a, b) => a.n - b.n)) {
    if (t.proof.state !== "proven" || seen.has(t.lineId)) continue;
    seen.add(t.lineId);
    items.push({ id: t.lineId, text: t.text, section: section.get(t.lineId) ?? "", by: "script", kind: KIND_LABEL[t.kind], checks: t.checks, proof: "Passed a correct sample, failed a broken one, and gave the same answer twice." });
  }
  for (const t of pack.tests) {
    if (seen.has(t.lineId) || pack.tests.some((o) => o.lineId === t.lineId && o.proof.state === "proven")) continue;
    seen.add(t.lineId);
    items.push({ id: t.lineId, text: t.text, section: section.get(t.lineId) ?? "", by: "rating", checks: t.checks, whyNotScript: `Its test was dropped: ${t.proof.reason ?? "the proof failed"}` });
  }
  for (const l of pack.noTest) {
    if (seen.has(l.lineId) || l.lineKind === "when") continue;
    seen.add(l.lineId);
    items.push({ id: l.lineId, text: l.text, section: section.get(l.lineId) ?? "", by: "rating", checks: "", whyNotScript: "No check kind fits its words, so only a person can judge it." });
  }
  return {
    promises: { skillId, items, checksHash: pack.hash, skillVersion: version || "not set" },
    coverage: coverageLine(promiseCoverage(anatomy, pack)),
  };
}

/** The tab for one skill: sample promises in sample mode, read from the file in a real repo, or why not. */
export function promisesFor(snap: Snapshot, skillId: string): PromisesView {
  const skill = snap.skills.find((s) => s.id === skillId);
  if (snap.mode !== "real") {
    const p = snap.promises.find((x) => x.skillId === skillId);
    return p ? { promises: p, coverage: "" } : { notChecked: "Not checked: the sample has promises for pdes-ux-writing only." };
  }
  if (!skill) return { notChecked: "Not checked: this skill is not in the last scan." };
  if (skill.problem) return { notChecked: `Not checked: ${skill.problem}` };
  try {
    return promisesOfFile(skill.id, absolute(skill.path), skill.version);
  } catch {
    return { notChecked: "Not checked: its SKILL.md could not be read." };
  }
}
