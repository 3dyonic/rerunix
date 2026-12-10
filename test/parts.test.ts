import { describe, expect, it } from "vitest";
import { partsOf } from "../src/core/parts";

const md = [
  "---", // 1
  "name: label-writer", // 2
  "description: Writes button labels.", // 3
  "  Use when a screen needs a label.", // 4
  "---", // 5
  "# Label writer", // 6
  "## Why this skill exists", // 7
  "Labels drift.", // 8
  "## When to use", // 9
  "On a new screen.", // 10
  "## Inputs", // 11
  "- The screen", // 12
  "## Workflow", // 13
  "### 1. Read the screen", // 14
  "Read it.", // 15
  "### 2. Write", // 16
  "Write it.", // 17
  "## Rules", // 18
  "- Never use Click here.", // 19
  "## Output format", // 20
  "```", // 21
  "Label: <text>", // 22
  "```", // 23
  "## Examples", // 24
  "Save, not OK.", // 25
  "## Done when", // 26
  "- Every button has a label.", // 27
  "",
].join("\n");

const spans = (m: string) => Object.fromEntries(partsOf(m).map((p) => [p.name, p.spans.map((s) => `${s.start}-${s.end}`)]));

describe("parts map", () => {
  it("finds each part with the lines it spans", () => {
    expect(spans(md)).toEqual({
      "front matter": ["1-5"],
      description: ["3-4"],
      why: ["7-8"],
      when: ["9-10"],
      inputs: ["11-12"],
      steps: ["13-17"],
      rules: ["18-19"],
      output: ["20-23"],
      examples: ["24-25"],
      "done check": ["26-27"],
    });
    expect(partsOf(md).find((p) => p.name === "output")!.spans[0].template).toBe(true);
  });

  it("leaves out topic headings that only look like a part", () => {
    const near = [
      "---",
      "name: x",
      "description: y",
      "---",
      "## Why repositories fail",
      "a",
      "## When to recommend skills",
      "b",
      "## Process metrics",
      "c",
      "## KB retrieval quality is poor",
      "d",
      "## How to work with me",
      "e",
      "## Red flags - stop and follow process",
      "f",
      "```",
      "## Steps",
      "```",
      "",
    ].join("\n");
    const p = Object.fromEntries(partsOf(near).map((x) => [x.name, x.found]));
    expect(p).toMatchObject({ why: false, when: false, steps: false, "done check": false, rules: true });
  });

  it("says a part is not found, and gives the same answer twice", () => {
    const bare = "# Just a title\nSome text.\n";
    expect(partsOf(bare).every((p) => !p.found)).toBe(true);
    expect(JSON.stringify(partsOf(md))).toBe(JSON.stringify(partsOf(md)));
  });
});
