import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { shapeOf, skillTemplates } from "../src/core/template";

const md = [
  "---", // 1
  "name: label-writer", // 2
  "description: Writes labels.", // 3
  "---", // 4
  "## Steps", // 5
  "```", // 6
  "# Not a template", // 7
  "```", // 8
  "## Output format", // 9
  "```markdown", // 10
  "# Copy deck: [flow]", // 11
  "Owner: [name]", // 12
  "## Strings", // 13
  "| Id | Copy | Limit |", // 14
  "|---|---|---|", // 15
  "| [id] | {text} | <n> |", // 16
  "- [ ] reviewed", // 17
  "```", // 18
  "",
].join("\n");

describe("output template", () => {
  it("reads the template in the output part: where, format, headings, columns, fields, blanks", () => {
    const [t, ...rest] = skillTemplates(md);
    expect(rest).toEqual([]);
    expect(t).toEqual({
      source: "SKILL.md",
      lines: { start: 10, end: 18 },
      format: "markdown",
      headings: ["Copy deck: [flow]", "Strings"],
      tables: [{ columns: ["Id", "Copy", "Limit"] }],
      fields: ["Owner"],
      placeholders: ["[flow]", "[name]", "[id]", "{text}", "<n>"],
    });
  });

  it("reads template files, keys as fields, and leaves tags and checkboxes out", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-tpl-"));
    fs.mkdirSync(path.join(dir, "templates"));
    fs.writeFileSync(path.join(dir, "templates", "report.json"), '{"title": "", "score": 0}');
    fs.writeFileSync(path.join(dir, "notes.md"), "# Notes");
    const t = skillTemplates("---\nname: x\ndescription: y\n---\n# X\n", dir, ["templates/report.json", "notes.md"]);
    expect(t).toEqual([{ source: "templates/report.json", format: "json", headings: [], tables: [], fields: ["title", "score"], placeholders: [] }]);
    fs.rmSync(dir, { recursive: true, force: true });
    expect(shapeOf("<html><head><title>{title}</title></head></html>", "html").placeholders).toEqual(["{title}"]);
    expect(shapeOf("---\nname: x\nevent: file\n---\nBody", "markdown").fields).toEqual(["name", "event"]);
  });

  it("finds no template where the output part has none, and answers the same twice", () => {
    expect(skillTemplates("---\nname: x\ndescription: y\n---\n## Output\nA short note.\n")).toEqual([]);
    expect(JSON.stringify(skillTemplates(md))).toBe(JSON.stringify(skillTemplates(md)));
  });
});
