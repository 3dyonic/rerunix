import { describe, expect, it } from "vitest";
import { skillInputs } from "../src/core/inputs";

const md = [
  "---", // 1
  "name: label-writer", // 2
  "description: Writes labels.", // 3
  "argument-hint: [screen]", // 4
  "---", // 5
  "## Inputs", // 6
  "- **The screen**: a screenshot or a link", // 7
  "- Tone: formal or friendly", // 8
  "- Earlier labels, if you have them", // 9
  "- Brand words (optional)", // 10
  "  - nested detail, not an input", // 11
  "If you have none of this, I start from the screen alone.", // 12
  "```", // 13
  "- not an input either", // 14
  "```", // 15
  "## Steps", // 16
  "1. Read $ARGUMENTS", // 17
  "",
].join("\n");

describe("inputs", () => {
  it("lists each input with its line, optional or not, file or not, and the fallback line", () => {
    const r = skillInputs(md);
    expect(r.found).toBe(true);
    expect(r.items).toEqual([
      { line: 7, label: "The screen", optional: false, file: true },
      { line: 8, label: "Tone", optional: false, file: false },
      { line: 9, label: "Earlier labels, if you have them", optional: true, file: false },
      { line: 10, label: "Brand words (optional)", optional: true, file: false },
    ]);
    expect(r.fallback).toEqual([12]);
    expect(r.arguments).toEqual({ hint: "[screen]", names: [], usedInBody: true });
  });

  it("reads Before starting as inputs, leaves a topic heading out, and finds no fallback where none is said", () => {
    const before = skillInputs("---\nname: x\ndescription: y\n---\n## Before starting\n1. The period\n2. The people\n");
    expect(before.items.map((i) => i.label)).toEqual(["The period", "The people"]);
    expect(before.fallback).toEqual([]);
    const topic = skillInputs("---\nname: x\ndescription: y\n---\n## Hook input format\n- session_id\n## Context\n- a file\n");
    expect(topic.found).toBe(false);
    expect(topic.items).toEqual([]);
  });

  it("reads named arguments, and answers the same twice", () => {
    const r = skillInputs("---\nname: x\ndescription: y\narguments: [issue, branch]\n---\nUse $1.\n");
    expect(r.arguments).toEqual({ names: ["issue", "branch"], usedInBody: true });
    expect(JSON.stringify(skillInputs(md))).toBe(JSON.stringify(skillInputs(md)));
  });
});
