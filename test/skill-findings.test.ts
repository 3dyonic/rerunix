import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bodyStart, CUT_MARKER, estimateTokens, keptBodyChars, loadedChars, putBackHeader, skillFindings, skillFindingsOfFile, skillFindingsText } from "../src/core/skill-findings";

const skills = path.join(__dirname, "fixtures/repo/.claude/skills");

describe("skill-only findings", () => {
  it("pdes-ux-writing: 37 of 38 lines are held by words only", () => {
    const f = skillFindingsOfFile("pdes-ux-writing", path.join(skills, "pdes-ux-writing/SKILL.md"));
    expect(f).toMatchObject({ instructionLines: 38, wordsOnly: 37, missingFiles: [], pastKeptPart: [] });
    // Line 28 holds the example message "Name must be 35 characters or less": a quoted example is not a claim.
    expect(f.claimsControl).toEqual([]);
    expect(skillFindingsText(f)).toContain("Held by words only: 37 of 38 lines.");
    expect(skillFindingsText(f)).toContain("They are not a score");
  });

  const MD = [
    "---",
    "name: lint",
    "description: Use when linting.",
    "---",
    "## Rules",
    "- This rule is always enforced: no raw hex colors.",
    "- You must run `npm run lint` before you finish.",
    "- Commits to main are blocked.",
    "## Steps",
    "1. Run scripts/lint.py on the file.",
  ].join("\n");

  it("lists a line that says it is enforced when nothing holds it", () => {
    const f = skillFindings("lint", MD, ["SKILL.md", "scripts/lint.py"]);
    // Line 7 names a command, so something holds it: it is not listed.
    expect(f.claimsControl).toEqual([
      { lineId: "l6-1", n: 6, text: "This rule is always enforced: no raw hex colors.", word: "always enforced" },
      { lineId: "l8-1", n: 8, text: "Commits to main are blocked.", word: "blocked" },
    ]);
    expect(f.missingFiles).toEqual([]);
  });

  it("lists a named file that is not in the skill folder", () => {
    const f = skillFindings("lint", MD, ["SKILL.md"]);
    expect(f.missingFiles).toEqual([{ lineId: "l10-1", n: 10, text: "Run scripts/lint.py on the file", files: ["scripts/lint.py"] }]);
    expect(skillFindingsText(f)).toContain("line 10 (scripts/lint.py)");
  });

  it("lists the lines past the part Claude Code keeps after a compaction", () => {
    const filler = Array.from({ length: 260 }, (_, i) => `- Rule number ${i + 1} is a long filler line that only exists to make this made-up skill file large enough.`);
    const big = ["## Rules", ...filler, "## Done When", "- The last promise"].join("\n");
    const f = skillFindings("big", big);
    expect(f.bodyChars).toBeGreaterThan(f.keptChars);
    expect(f.pastKeptPart.length).toBeGreaterThan(10);
    expect(f.pastKeptPart.at(-1)).toMatchObject({ text: "The last promise" });
    expect(f.pastKeptPart.length).toBeLessThan(f.instructionLines);
    expect(skillFindingsText(f)).toContain("Past the part Claude Code keeps after a compaction");
  });

  it("counts a load as the header naming the folder and the body, with its trailing newline", () => {
    const dir = "/home/me/.claude/skills/brief";
    const md = "---\nname: brief\ndescription: x\n---\n\n# Brief\nWrite it.\n";
    expect(loadedChars(md, dir)).toBe(putBackHeader(dir).length + "# Brief\nWrite it.\n".length);
    expect(estimateTokens(250)).toBe(100);
  });

  it("keeps 20,000 characters in all: the header naming the folder, the body, and the cut marker", () => {
    const dir = "/home/me/.claude/skills/big";
    const kept = keptBodyChars(dir);
    expect(kept + putBackHeader(dir).length + CUT_MARKER.length).toBe(20000);
    const md = ["---", "name: big", "description: x", "---", "", "", "a".repeat(kept - 1), "b"].join("\n");
    expect(md.slice(bodyStart(md), bodyStart(md) + 3)).toBe("aaa");
    const f = skillFindings("big", md, [], dir);
    expect(f.bodyChars).toBe(kept + 1);
  });

  it("runs on every fixture skill without error, same output twice", () => {
    for (const id of fs.readdirSync(skills)) {
      const file = path.join(skills, id, "SKILL.md");
      expect(skillFindingsText(skillFindingsOfFile(id, file))).toBe(skillFindingsText(skillFindingsOfFile(id, file)));
    }
  });
});
