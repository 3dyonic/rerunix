import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { anatomyOfFile, readAnatomy } from "../src/core/anatomy";
import { brokenItems, lengthOf, makeTests, pairChecks, parseTests, prove, runOnOutput, runnable, shapeOf, stepProof, testStates, testsSummary, writeTests } from "../src/core/line-tests";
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

describe("more kinds, each filled from the line's own words", () => {
  const one = (line: string) => makeTests(skill(line)).tests[0];
  const items = (...texts: string[]) => texts.map((text, i) => ({ key: `i${i + 1}`, text }));

  it('text pattern: a ban on texts "such as" an example catches texts of the same shape', () => {
    const test = one("- Never use raw colors such as `bg-blue-500` or `text-red-600`. Use the tokens in `tokens.css`.");
    expect(test.kind).toBe("text-pattern");
    expect(test.targets).toEqual([{ name: "bg-blue-500", as: "example", shape: "[a-z]+-[a-z]+-\\d+" }]);
    expect(test.strength).toBe("proxy");
    expect(test.proof).toEqual({ state: "proven" });
    expect(runOnOutput(test, items('<p className="text-emerald-600">Hi</p>', "text-muted-foreground")).broken).toEqual(["i1"]);
    expect(runOnOutput(test, items("text-muted-foreground", "bg-primary")).pass).toBe(true);
  });

  it("text pattern: a bare code-like example with a digit counts, a plain word does not", () => {
    const test = one("- No error codes like ERR_402 are shown to people");
    expect(test.kind).toBe("text-pattern");
    expect(runOnOutput(test, items("Payment failed (PAY_17).", "Try another card.")).broken).toEqual(["i1"]);
    expect(shapeOf("blue")).toBeNull();
    expect(shapeOf("two words")).toBeNull();
    expect(makeTests(skill("- Never write words like `blue` in a label.")).tests[0]?.kind).not.toBe("text-pattern");
  });

  it("a never word bans a text only in its own clause, and not a quoted verb", () => {
    expect(bannedTexts("Scan the file (or, if no target file, the prompt) for markers - `import openai`, `gpt-4`.")).toEqual([]);
    expect(bannedTexts('Rewrite it onto another path, and never "correct" its kind.')).toEqual([]);
    expect(bannedTexts('A button names its action ("Send invite"), never "Submit" or "OK".').map((b) => b.text)).toEqual(["Submit", "OK"]);
  });

  it("always written: the output must hold the text the line names", () => {
    const test = one('- Every commit message ends with "Signed-off-by".');
    expect(test.kind).toBe("always-written");
    expect(test.proof).toEqual({ state: "proven" });
    expect(runOnOutput(test, items("Fix the login form", "signed-off-by: A Person"))).toEqual({ pass: true, broken: [] });
    expect(runOnOutput(test, items("Fix the login form"))).toEqual({ pass: false, broken: [], why: 'Not found: "Signed-off-by"' });
  });

  it("always written: an example in brackets is not a demand, and a never line stays a ban", () => {
    expect(makeTests(skill('- A button names its action ("Send invite").')).tests).toEqual([]);
    expect(one('- Every label must avoid "Click here".').kind).toBe("never-written");
  });

  it("length limit: read outside quoted text, in characters or words", () => {
    const chars = one("- Keep every subject line under 60 characters.");
    expect(chars.kind).toBe("length-limit");
    expect(chars.targets[0]).toMatchObject({ max: 59, unit: "characters" });
    expect(runOnOutput(chars, items("x".repeat(59), "y".repeat(60))).broken).toEqual(["i2"]);
    const words = one("- A description is 25 words or fewer.");
    expect(words.targets[0]).toMatchObject({ max: 25, unit: "words" });
    expect(runOnOutput(words, items(Array(26).fill("word").join(" "))).pass).toBe(false);
    expect(lengthOf("naïve 👩‍👩‍👧 ok", "characters")).toBe(10);
    // The number sits inside a quoted example: the line sets no limit.
    expect(makeTests(skill('- A wrong entry gets a description ("Name must be 35 characters or less").')).tests).toEqual([]);
  });

  it("runs every output kind on both sides of a pair, in line order", () => {
    const pack = makeTests(skill('- No button reads "Submit".', "- Never use raw colors such as `bg-blue-500`.", '- Every reply ends with "Thanks".', "- Run `npm run build` at the end."));
    const checks = pairChecks(pack, items("Save", "Thanks"), items("Submit", "bg-red-200"));
    expect(checks.map((c) => c.kind)).toEqual(["never-written", "text-pattern", "always-written"]);
    expect(checks.map((c) => c.withSkill.pass)).toEqual([true, true, true]);
    expect(checks.map((c) => c.noSkill.pass)).toEqual([false, false, false]);
    expect(checks[2].noSkill.why).toBe('Not found: "Thanks"');
    expect(JSON.stringify(pairChecks(pack, items("Save", "Thanks"), items("Submit", "bg-red-200")))).toBe(JSON.stringify(checks));
  });
});
