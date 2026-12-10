import { describe, expect, it } from "vitest";
import { exampleKind, readAnatomy } from "../src/core/anatomy";
import { ruleWord, skillRules } from "../src/core/rules";

const md = [
  "---", // 1
  "name: error-writer", // 2
  "description: Writes error messages.", // 3
  "---", // 4
  "## Rules", // 5
  "- Say what happened and what to do next.", // 6
  "- Examples:", // 7
  '  - "Payment failed. Try another card."', // 8
  '  - "Upload failed. Never retry more than twice."', // 9
  "- Timing: right after the failure", // 10
  "- Bad: \"Oops, something went wrong.\"", // 11
  "- ❌ Use the word error in a title", // 12
  "", // 13
  "Example:", // 14
  "Your card was declined.", // 15
  "", // 16
  "- Never blame the person.", // 17
  "",
].join("\n");

describe("examples kept apart from instructions", () => {
  it("moves labelled examples and the lines under a bare label out of the instructions", () => {
    const a = readAnatomy({ skillId: "error-writer", markdown: md });
    expect(a.examples.map((e) => [e.n, e.kind])).toEqual([
      [7, "example"],
      [8, "example"],
      [9, "example"],
      [11, "bad"],
      // "Example:" and the line under it are one wrapped paragraph, so one entry.
      [14, "example"],
    ]);
    const lines = a.lines.map((l) => l.n);
    expect(lines).toEqual(expect.arrayContaining([6, 10, 12, 17]));
    expect(lines).not.toContain(8);
    expect(lines).not.toContain(14);
    // The "never" inside an example is not a rule of the skill; the ❌ item is.
    expect(skillRules(a, md).map((r) => [r.line, r.word, r.strength])).toEqual([
      [12, "❌", "forbids"],
      [17, "never", "forbids"],
    ]);
  });

  it("reads the label, not a word that only looks like one", () => {
    expect(exampleKind("e.g. a short label")).toBe("example");
    expect(exampleKind("✅ Good: Save changes")).toBe("good");
    expect(exampleKind("Before: We're excited to announce")).toBe("bad");
    expect(exampleKind("Sample: who (segment, n)")).toBeUndefined();
    expect(exampleKind("Examples of good labels are below")).toBeUndefined();
    expect(exampleKind("Do: keep it short")).toBeUndefined();
    expect(ruleWord("✅ Test hooks thoroughly")).toEqual({ word: "✅", strength: "requires" });
  });

  it("answers the same twice", () => {
    expect(JSON.stringify(readAnatomy({ skillId: "x", markdown: md }))).toBe(JSON.stringify(readAnatomy({ skillId: "x", markdown: md })));
  });
});
