import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error: a plain script with no type file
import { setVersion } from "../scripts/set-version.mjs";

const FILES = ["package.json", ".claude-plugin/plugin.json", ".claude-plugin/marketplace.json", "skills/rerunix/SKILL.md"];
const current = JSON.parse(fs.readFileSync("package.json", "utf8")).version as string;

/** A copy of the files that carry the version, in a fresh folder. */
function copy(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-version-"));
  for (const f of FILES) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.copyFileSync(f, path.join(dir, f));
  }
  return dir;
}
const read = (dir: string, f: string) => fs.readFileSync(path.join(dir, f), "utf8");

describe("setting the version for a release candidate", () => {
  it("changes it in the package, the plugin, its server, the marketplace entry and the skill", () => {
    const dir = copy();
    setVersion(dir, "9.9.0-rc1.1");
    const plugin = JSON.parse(read(dir, ".claude-plugin/plugin.json"));
    const entry = JSON.parse(read(dir, ".claude-plugin/marketplace.json")).plugins.find((p: { name: string }) => p.name === "rerunix");
    expect(JSON.parse(read(dir, "package.json")).version).toBe("9.9.0-rc1.1");
    expect(plugin.version).toBe("9.9.0-rc1.1");
    expect(plugin.mcpServers.rerunix.args).toContain("rerunix@9.9.0-rc1.1");
    expect(entry.version).toBe("9.9.0-rc1.1");
    expect(entry.source.version).toBe("9.9.0-rc1.1");
    expect(read(dir, "skills/rerunix/SKILL.md")).toMatch(/^ {2}version: 9\.9\.0-rc1\.1$/m);
  });

  it("leaves no copy of the old version behind", () => {
    const dir = copy();
    setVersion(dir, "9.9.0-rc1.1");
    for (const f of FILES) expect(read(dir, f), f).not.toContain(current);
  });

  it("is what the release candidate build uses", () => {
    expect(fs.readFileSync("scripts/rc.mjs", "utf8")).toMatch(/setVersion\(dir, pkg\.version\)/);
  });
});
