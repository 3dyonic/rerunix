import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { anatomyOfFile, readAnatomy } from "../src/core/anatomy";
import { brokenItems, makeTests, parseTests, prove, runnable, stepProof, testStates, testsSummary, writeTests } from "../src/core/line-tests";
import { bannedTexts } from "../src/core/observe";

const pdesFile = path.join(__dirname, "fixtures/repo/.claude/skills/pdes-ux-writing/SKILL.md");
const pdes = () => anatomyOfFile("pdes-ux-writing", pdesFile);
const lintCopy = () => anatomyOfFile("lint-copy", path.join(__dirname, "fixtures/observe-repo/.claude/skills/lint-copy/SKILL.md"));

const skill = (...lines: string[]) =>
  readAnatomy({ skillId: "demo", markdown: ["---", "name: demo", "description: Use for a demo.", "---", "## Rules", ...lines].join("\n"), files: [] });

describe("tests from a skill's own words", () => {
  it("fills a never-written test from the line that bans three button labels", () => {
    const pack = makeTests(pdes());
    const test = pack.tests.find((t) => t.n === 56)!;
    expect(test.kind).toBe("never-written");
    expect(test.targets.map((t) => t.name)).toEqual(["Submit", "OK", "Click here"]);
    expect(test.proof).toEqual({ state: "proven" });
    expect(brokenItems(test, [{ key: "cta", text: "Submit" }])).toEqual(["cta"]);
    expect(brokenItems(test, [{ key: "cta", text: "Send invite" }, { key: "note", text: "Submitted on Monday" }])).toEqual([]);
  });

  it("shows two lines that ban the same labels as sharing one test", () => {
    const pack = makeTests(pdes());
    const step = pack.tests.find((t) => t.n === 27)!;
    const promise = pack.tests.find((t) => t.n === 56)!;
    expect(step.sharesWith).toBe(promise.lineId);
    expect(promise.sharesWith).toBeUndefined();
    expect(runnable(pack, "never-written").map((t) => t.n)).toEqual([56]);
  });

  it("leaves a line with no test when no kind fits, and never forces one", () => {
    const pack = makeTests(pdes());
    const none = pack.noTest.map((l) => l.text);
    expect(none.some((t) => t.startsWith("Plain words a user would say"))).toBe(true);
    // The line says what an error reads. The "not" sits inside the quoted text, so nothing is banned.
    expect(none.some((t) => t.includes('reads "cause not confirmed"'))).toBe(true);
    expect(bannedTexts('An unknown cause reads "cause not confirmed" and then "ask engineering".')).toEqual([]);
  });

  it("counts every words-only line once: with a test or with none", () => {
    const anatomy = pdes();
    const pack = makeTests(anatomy);
    const words = pack.tests.filter((t) => t.heldBy === "words").length + pack.noTest.filter((l) => l.heldBy === "words").length;
    expect(words).toBe(anatomy.heldBy.words);
    expect(testsSummary(anatomy, pack).split("\n").slice(0, 3)).toEqual([
      "pdes-ux-writing   tests from the skill's own words",
      "Words only              37 lines: 2 with a proven test · 0 dropped · 35 with no test",
      "Script, tool, template  1 line: 0 with a proven test · 0 dropped · 1 with no test",
    ]);
  });

  it("gives a line that names a script or a command a step test, proven on made-up actions", () => {
    const pack = makeTests(lintCopy());
    const steps = pack.tests.filter((t) => t.kind === "step-happened");
    expect(steps.map((t) => t.targets[0].name)).toEqual(["scripts/lint_strings.py", "npm run lint:tables", "npm run build"]);
    expect(steps.every((t) => t.proof.state === "proven")).toBe(true);
    expect(stepProof(steps[0], [{ type: "command", command: "python .claude/skills/lint-copy/scripts/lint_strings.py deck.md" }])).not.toBeNull();
    expect(stepProof(steps[0], [{ type: "command", command: "ls scripts" }, { type: "tool", name: "Read" }])).toBeNull();
  });

  it("drops a test that fails its proof and lists it with the reason", () => {
    const pack = makeTests(skill('- Never write "Save changes" on a button.', '- Never write "Apply" on a button.'));
    const dropped = pack.tests.find((t) => t.targets[0].name === "Save changes")!;
    expect(dropped.proof.state).toBe("dropped");
    expect(dropped.proof.reason).toContain("Save changes");
    expect(runnable(pack, "never-written").map((t) => t.targets[0].name)).toEqual(["Apply"]);
    expect(testsSummary(skill('- Never write "Save changes" on a button.'), makeTests(skill('- Never write "Save changes" on a button.')))).toContain("dropped:");
  });

  it("proves the same way twice", () => {
    const targets = [{ name: "Submit", as: "copy" as const }];
    expect(prove("never-written", targets)).toEqual(prove("never-written", targets));
    expect(prove("step-happened", [{ name: "npm run build", as: "command" }])).toEqual({ state: "proven" });
  });

  it("gives the same pack and the same hash for the same SKILL.md", () => {
    expect(JSON.stringify(makeTests(pdes()))).toBe(JSON.stringify(makeTests(pdes())));
    expect(makeTests(pdes()).hash).toMatch(/^[0-9a-f]{12}$/);
  });

  it('marks a test "line gone" when one word of its line changes, and the new pack has a new hash', () => {
    const before = makeTests(pdes());
    const changed = fs.readFileSync(pdesFile, "utf8").replace('No button reads "Submit", "OK" or "Click here"', 'No button says "Submit", "OK" or "Click here"');
    const now = readAnatomy({ skillId: "pdes-ux-writing", markdown: changed, files: [] });
    const states = testStates(before, now);
    expect(states.find((s) => s.test.n === 56)!.state).toBe("line gone");
    expect(states.find((s) => s.test.n === 27)!.state).toBe("current");
    expect(makeTests(now).hash).not.toBe(before.hash);
  });

  it("fails the whole pack when a test is of a kind that is not on the list, or the pack was changed", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-tests-"));
    const pack = makeTests(pdes());
    const file = writeTests(pack, root);
    expect(path.relative(root, file)).toBe(path.join(".rerunix", "tests", `pdes-ux-writing@${pack.skillHash}.json`));
    expect(parseTests(fs.readFileSync(file, "utf8"))).toEqual(pack);

    const odd = { ...pack, tests: [...pack.tests, { ...pack.tests[0], kind: "tone-is-warm" }] };
    expect(() => parseTests(JSON.stringify(odd))).toThrow(/kind Rerunix does not know: "tone-is-warm"/);

    const edited = { ...pack, tests: pack.tests.map((t) => (t.n === 56 ? { ...t, targets: [{ name: "Submit", as: "copy" }] } : t)) };
    expect(() => parseTests(JSON.stringify(edited))).toThrow(/changed after it was made/);
  });
});
