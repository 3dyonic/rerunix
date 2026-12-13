import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Given a folder, Claude Code validates the marketplace file in it and never the plugin file.
// Both checks that install the packed plugin must name each manifest and read what was validated.
const root = path.resolve(__dirname, "..");
describe.each(["scripts/pack-check.mjs", "scripts/plugin-check.mjs"])("%s", (file) => {
  const src = fs.readFileSync(path.join(root, file), "utf8");
  it("validates the plugin file and the marketplace file one by one", () => {
    expect(src).toContain('[["plugin.json", "plugin"], ["marketplace.json", "marketplace"]]');
    expect(src).toContain('claude("plugin", "validate", "--strict", path.join(pkgDir, ".claude-plugin", file))');
  });
  it("checks Claude Code said which manifest it validated and that it passed", () => {
    expect(src).toContain("out.includes(`Validating ${kind} manifest`)");
    expect(src).toContain('out.includes("Validation passed")');
  });
  it("never validates the bare package folder", () => {
    expect(src).not.toMatch(/"validate", "--strict", pkgDir\)/);
  });
});
