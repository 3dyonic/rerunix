import { describe, expect, it } from "vitest";
import { readAnatomy } from "../src/core/anatomy";
import { doneCheck } from "../src/core/done-check";
import { skillTemplates } from "../src/core/template";

const md = [
  "---", // 1
  "name: copy-deck", // 2
  "description: Writes a copy deck.", // 3
  "---", // 4
  "## Steps", // 5
  "1. Write the strings.", // 6
  "2. You're done when every string has an owner.", // 7
  "## Output format", // 8
  "| Id | Copy | Owner |", // 9
  "|---|---|---|", // 10
  "| [id] | [text] | [name] |", // 11
  "## Done when", // 12
  "- Every row has an Owner", // 13
  "- Each label is under 30 characters", // 14
  "- `npm run lint` passes", // 15
  "- Touch targets 44px or larger", // 16
  "- The tone feels friendly", // 17
  "- Example: \"Save\" is fine", // 18
  "",
].join("\n");

describe("done check", () => {
  it("lists each criterion with what a fixed rule could check, and judgment-only ones as such", () => {
    const d = doneCheck(readAnatomy({ skillId: "copy-deck", markdown: md }), md, skillTemplates(md));
    expect(d.map((x) => [x.line, x.checkable, x.inPart])).toEqual([
      [7, ["template"], false],
      [13, ["template"], true],
      [14, ["number"], true],
      [15, ["file or command", "script or tool"], true],
      [16, ["number"], true],
      [17, [], true],
    ]);
  });

  it("finds nothing where no done check is written, and answers the same twice", () => {
    const none = "---\nname: x\ndescription: y\n---\n## Steps\n1. Do it.\n";
    expect(doneCheck(readAnatomy({ skillId: "x", markdown: none }), none)).toEqual([]);
    const a = readAnatomy({ skillId: "x", markdown: md });
    expect(JSON.stringify(doneCheck(a, md, skillTemplates(md)))).toBe(JSON.stringify(doneCheck(a, md, skillTemplates(md))));
  });
});
