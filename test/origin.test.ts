import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { originOf, readSourcesManifest, scan } from "../src/core/scan";
import { pageWindow } from "../lib/pages";

function repo(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-origin-"));
  for (const [f, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), body);
  }
  return root;
}
const skill = (name: string, extra = "") => `---\nname: ${name}\ndescription: Use for "fix my error messages".${extra}\n---\n`;

describe("where a skill came from", () => {
  it("reads SKILLS-SOURCES.md first", () => {
    const root = repo({
      "SKILLS-SOURCES.md": "| Folder | Resource | Source |\n|---|---|---|\n| ux-copy | UX pack (90n) | https://github.com/90n/ux |\n",
      ".claude/skills/ux-copy/SKILL.md": skill("ux-copy"),
    });
    const m = readSourcesManifest(root);
    expect(m.get("ux-copy")).toEqual({ label: "UX pack (90n)", url: "https://github.com/90n/ux", how: "manifest" });
    expect(scan(root).skills[0].origin?.label).toBe("UX pack (90n)");
  });

  it("then a plugin above it, then the pack folder, then the author", () => {
    const root = repo({
      "plugins/design/.claude-plugin/plugin.json": JSON.stringify({ name: "design-plugin" }),
      "plugins/design/skills/critique/SKILL.md": skill("critique"),
      "packs/leaders/skills/okrs/SKILL.md": skill("okrs"),
      ".claude/skills/hue/SKILL.md": skill("hue", "\nauthor: dominikmartn"),
      ".claude/skills/lonely/SKILL.md": skill("lonely"),
    });
    const by = Object.fromEntries(scan(root).skills.map((s) => [s.name, s.origin]));
    expect(by.critique).toEqual({ label: "design-plugin", how: "plugin" });
    expect(by.okrs).toEqual({ label: "leaders", how: "folder" });
    expect(by.hue).toEqual({ label: "dominikmartn", how: "author" });
    expect(by.lonely).toBeUndefined();
    expect(originOf(path.join(root, ".claude/skills/lonely/SKILL.md"), root, new Map(), "Unknown")).toBeUndefined();
  });
});

describe("page numbers", () => {
  it("shows every page when there are few", () => {
    expect(pageWindow(1, 3)).toEqual([1, 2, 3]);
  });
  it("folds the middle of a long list", () => {
    expect(pageWindow(1, 37)).toEqual([1, 2, 3, 4, 5, null, 37]);
    expect(pageWindow(18, 37)).toEqual([1, null, 16, 17, 18, 19, 20, null, 37]);
    expect(pageWindow(37, 37)).toEqual([1, null, 33, 34, 35, 36, 37]);
  });
});
