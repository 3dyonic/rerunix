import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { skillBundle } from "../src/core/bundle";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-bundle-"));
const files: Record<string, string> = {
  "SKILL.md": ["---", "name: deck", "description: Builds a deck.", "---", "Read `references/guide.md` first.", "Run `scripts/build.py`, then `scripts/run.js`.", "Fonts are in assets/.", ""].join("\n"),
  "references/guide.md": "See ../templates/slide.md for the layout.\n",
  "templates/slide.md": "# [Title]\n",
  "scripts/build.py": "import json\n",
  "scripts/lib/index.js": "module.exports = {};\n",
  "scripts/run.js": "require('./lib');\nrequire('./util/fmt');\n",
  "scripts/util/fmt.js": "",
  "assets/font.ttf": "",
  "old/notes.md": "Mentions scripts/never.sh\n",
  "scripts/never.sh": "",
  "LICENSE.txt": "",
};
for (const [f, text] of Object.entries(files)) {
  fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
  fs.writeFileSync(path.join(dir, f), text);
}
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("bundled files", () => {
  const b = skillBundle(files["SKILL.md"], dir, Object.keys(files));
  const by = Object.fromEntries(b.map((x) => [x.path, x]));

  it("says which SKILL.md line names each file, and follows names through reached files", () => {
    expect(by["references/guide.md"]).toMatchObject({ kind: "reference", lines: [5], reached: true });
    expect(by["scripts/build.py"]).toMatchObject({ kind: "script", lines: [6], reached: true });
    expect(by["assets/font.ttf"]).toMatchObject({ kind: "asset", lines: [], byFolder: true, reached: true });
    // Written from the reference's own folder.
    expect(by["templates/slide.md"]).toMatchObject({ kind: "template", via: "references/guide.md", reached: true });
  });

  it("reports what nothing points to, and leaves packaging files out", () => {
    expect(by["old/notes.md"].reached).toBe(false);
    // Named only by a file that is itself unreached; naming scripts/build.py does not name the scripts folder.
    expect(by["scripts/never.sh"]).toMatchObject({ reached: false, byFolder: false });
    expect(by["LICENSE.txt"]).toBeUndefined();
    expect(by["SKILL.md"]).toBeUndefined();
  });

  it("follows script imports written without an extension or by folder, and answers the same twice", () => {
    expect(by["scripts/run.js"].lines).toEqual([6]);
    expect(by["scripts/lib/index.js"]).toMatchObject({ reached: true, via: "scripts/run.js" });
    expect(by["scripts/util/fmt.js"].reached).toBe(true);
    expect(JSON.stringify(skillBundle(files["SKILL.md"], dir, Object.keys(files)))).toBe(JSON.stringify(b));
  });
});
