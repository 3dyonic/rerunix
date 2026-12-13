import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { frontMatterSource, originOf, packFolder, pluginMaker, readSourcesManifest, repoFromUrl, scan } from "../src/core/scan";
import { pageWindow } from "../lib/pages";

function repo(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-origin-"));
  for (const [f, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), body);
  }
  return root;
}
const skill = (name: string, extra = "") => `---\nname: ${name}\ndescription: Use when the user asks to fix error messages.${extra}\n---\n`;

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

  it("keeps the pack folder from the manifest's Path column, so packs from one repo stay apart", () => {
    const root = repo({
      "SKILLS-SOURCES.md":
        "| Folder | Resource | Source | Commit | Path |\n|---|---|---|---|---|\n" +
        "| research-a | UX Research pack (90n) | https://github.com/o/claude-skills | 1 | packs/ux-research-pack/skills/research-a |\n" +
        "| lead-a | Design Leaders pack (90n) | https://github.com/o/claude-skills | 1 | packs/design-leaders-pack/skills/lead-a |\n",
    });
    const m = readSourcesManifest(root);
    expect(m.get("research-a")?.path).toBe("packs/ux-research-pack");
    expect(m.get("lead-a")?.path).toBe("packs/design-leaders-pack");
    expect(packFolder("skills/shadcn")).toBeUndefined();
    expect(packFolder(".")).toBeUndefined();
    expect(packFolder("design-ops/skills/handoff-spec")).toBe("design-ops");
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
    expect(by.lonely).toEqual({ label: "Other", how: "none" });
    expect(originOf(path.join(root, ".claude/skills/lonely/SKILL.md"), { root, manifest: new Map(), submodules: [] }, undefined, undefined)).toBeUndefined();
  });

  it("takes a plugin skill's maker from the author its plugin.json names, not from the plugin's name", () => {
    const root = repo({
      "plugins/sec/.claude-plugin/plugin.json": JSON.stringify({ name: "claude-security", author: { name: "Anthropic" } }),
      "plugins/sec/skills/scan/SKILL.md": skill("scan"),
      "plugins/plain/.claude-plugin/plugin.json": JSON.stringify({ name: "plain-plugin", author: "Jane" }),
      "plugins/plain/skills/tidy/SKILL.md": skill("tidy"),
      "plugins/own/.claude-plugin/plugin.json": JSON.stringify({ name: "own-plugin", author: { name: "Org" } }),
      "plugins/own/skills/mine/SKILL.md": skill("mine", "\nauthor: Sam"),
      "plugins/none/.claude-plugin/plugin.json": JSON.stringify({ name: "no-author" }),
      "plugins/none/skills/bare/SKILL.md": skill("bare"),
    });
    const by = Object.fromEntries(scan(root).skills.map((s) => [s.name, s.maker]));
    expect(by).toMatchObject({ scan: "Anthropic", tidy: "Jane", mine: "Sam", bare: "no-author" });
    expect(pluginMaker(path.join(root, "plugins/none/skills/bare/SKILL.md"), root)).toBeUndefined();
  });

  it("works without SKILLS-SOURCES.md: submodule, git clone, front matter, parent, prefix, Other", () => {
    const files: Record<string, string> = {
      ".gitmodules": '[submodule "vendor/ux"]\n\tpath = vendor/ux\n\turl = https://github.com/acme/ux-skills.git\n',
      "vendor/ux/copy/SKILL.md": skill("copy"),
      "cloned/.git/config": '[remote "origin"]\n\turl = git@github.com:jane/skills.git\n',
      "cloned/hue/SKILL.md": skill("hue"),
      ".claude/skills/linter/SKILL.md": skill("linter", "\nmetadata:\n  repository: https://github.com/bob/lint-skill"),
      ".claude/skills/illustration-animator/SKILL.md": skill("illustration-animator", "\nauthor: Icons8"),
      ".claude/skills/illustration-animator/complex-animation/SKILL.md": skill("complex-animation"),
      ".claude/skills/illustration-animator/simple-animation/SKILL.md": skill("simple-animation"),
      ".claude/skills/solo/SKILL.md": skill("solo"),
    };
    for (const n of ["plan", "interview", "survey", "persona", "synth"]) files[`.claude/skills/research-${n}/SKILL.md`] = skill(`research-${n}`);
    files[".claude/skills/law-one/SKILL.md"] = skill("law-one");
    const root = repo(files);
    const by = Object.fromEntries(scan(root).skills.map((s) => [s.name, s.origin]));
    expect(by.copy).toEqual({ label: "acme/ux-skills", url: "https://github.com/acme/ux-skills", how: "submodule" });
    expect(by.hue?.label).toBe("jane/skills");
    expect(by.linter).toEqual({ label: "bob/lint-skill", url: "https://github.com/bob/lint-skill", how: "front-matter" });
    expect(by["illustration-animator"]).toEqual({ label: "Icons8", how: "author" });
    expect(by["complex-animation"]).toEqual({ label: "Icons8", how: "parent" });
    expect(by["simple-animation"]).toEqual({ label: "Icons8", how: "parent" });
    expect(by["research-plan"]).toEqual({ label: "research", how: "prefix" });
    expect(by["law-one"]).toEqual({ label: "Other", how: "none" });
    expect(by.solo).toEqual({ label: "Other", how: "none" });
  });

  it("a skill with sub-skills and no source groups them under its own name", () => {
    const root = repo({
      ".claude/skills/animator/SKILL.md": skill("animator"),
      ".claude/skills/animator/loop/SKILL.md": skill("loop"),
    });
    const by = Object.fromEntries(scan(root).skills.map((s) => [s.name, s.origin]));
    expect(by.animator).toEqual({ label: "animator", how: "folder" });
    expect(by.loop).toEqual({ label: "animator", how: "parent" });
  });

  it("reads repo URLs", () => {
    expect(repoFromUrl("https://github.com/a/b.git")).toBe("a/b");
    expect(repoFromUrl("git@github.com:a/b")).toBe("a/b");
    expect(frontMatterSource({ source: { url: "https://github.com/x/y/tree/main" } })).toBe("x/y");
    expect(frontMatterSource({ homepage: "https://example.com" })).toBeUndefined();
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

describe("jobs read from a skill", () => {
  it("skips template slots and code, and files each job under its skills' source", async () => {
    const { jobTitle } = await import("../src/core/scan");
    expect(jobTitle("<scene> - bad", "x")).toBeNull();
    expect(jobTitle("{name} card", "x")).toBeNull();
    expect(jobTitle("fix my error messages", "x")).toBe("Fix error messages");
    const root = repo({
      "vendor/acme/skills/one/SKILL.md": skill("one"),
      "packs/leaders/skills/two/SKILL.md": skill("two"),
      "packs/leaders/skills/three/SKILL.md": skill("three"),
    });
    const r = scan(root);
    expect(r.jobs.find((j) => j.id === "fix-error-messages")?.category).toBe("2 sources");
  });
});

describe("skill ids", () => {
  it("gives same-named skills from different packs their own ids", () => {
    const root = repo({
      "packs/a/skills/ux-writing/SKILL.md": skill("ux-writing"),
      "packs/b/skills/ux-writing/SKILL.md": skill("ux-writing"),
    });
    const ids = scan(root).skills.map((s) => s.id);
    expect(new Set(ids).size).toBe(2);
    expect(ids).toContain("ux-writing");
    expect(ids).toContain("packs-b-skills-ux-writing");
  });
});
