import { describe, expect, it } from "vitest";
import { readAnatomy } from "../src/core/anatomy";
import { ruleWord, skillRules } from "../src/core/rules";

const md = [
  "---", // 1
  "name: label-writer", // 2
  "description: Writes labels.", // 3
  "---", // 4
  "## Steps", // 5
  "1. Read the screen. Never guess the action.", // 6
  "2. Write the label.", // 7
  "## Rules", // 8
  "- Labels must be sentence case.", // 9
  "- Don't end a label with a full stop.", // 10
  "- Prefer verbs.", // 11
  "- Do not use `never` as a label.", // 12
  "| Old | New |", // 13
  "|---|---|", // 14
  "| never | always |", // 15
  "",
].join("\n");

describe("rules", () => {
  it("lists every never, must and do-not line with its line, word, strength and place", () => {
    const r = skillRules(readAnatomy({ skillId: "label-writer", markdown: md }), md);
    expect(r.map((x) => [x.line, x.word, x.strength, x.inRules, x.text])).toEqual([
      [6, "never", "forbids", false, "Never guess the action."],
      [9, "must", "requires", true, "Labels must be sentence case."],
      [10, "don't", "forbids", true, "Don't end a label with a full stop."],
      [11, "prefer", "advises", true, "Prefer verbs."],
      [12, "do not", "forbids", true, "Do not use `never` as a label."],
    ]);
  });

  it("leaves out words that describe rather than instruct", () => {
    expect(ruleWord("Certain models do not support streaming.")).toBeUndefined();
    expect(ruleWord("Skills with subjective outputs often don't need them.")).toBeUndefined();
    expect(ruleWord("You don't have to use this exact wording.")).toBeUndefined();
    expect(ruleWord('Never write "click here".')).toEqual({ word: "never", strength: "forbids" });
    expect(ruleWord('Write it as "never" in quotes.')).toBeUndefined();
    expect(ruleWord("On a review run I do not rewrite the standards.")).toEqual({ word: "do not", strength: "forbids" });
    expect(ruleWord("It must not run twice.")).toEqual({ word: "must not", strength: "forbids" });
  });

  it("answers the same twice", () => {
    const a = readAnatomy({ skillId: "x", markdown: md });
    expect(JSON.stringify(skillRules(a, md))).toBe(JSON.stringify(skillRules(a, md)));
    const nested = "---\nname: x\ndescription: y\n---\n## Rules\n### Typography\n- Never use more than two fonts.\n## Steps\n1. Never skip the check.\n";
    expect(skillRules(readAnatomy({ skillId: "x", markdown: nested }), nested).map((r) => [r.line, r.inRules])).toEqual([[7, true], [9, false]]);
  });
});
