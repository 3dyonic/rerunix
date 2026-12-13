import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { anatomyOfFile, readAnatomy } from "../src/core/anatomy";
import { brokenItems, lengthOf, loadTestPack, makeTests, pairChecks, parseTests, prove, promiseCoverage, runOnOutput, runnable, shapeOf, stepProof, testStates, testsSummary, writeTests, coverageLine, type PromiseCoverage } from "../src/core/line-tests";
import { bannedTexts } from "../src/core/observe";
import { listedValues } from "../src/core/tables";

const deckFile = path.join(__dirname, "fixtures/repo/.claude/skills/write-flow-copy/SKILL.md");
const deckSkill = () => anatomyOfFile("write-flow-copy", deckFile);
const lintCopy = () => anatomyOfFile("lint-copy", path.join(__dirname, "fixtures/observe-repo/.claude/skills/lint-copy/SKILL.md"));

const skill = (...lines: string[]) =>
  readAnatomy({ skillId: "demo", markdown: ["---", "name: demo", "description: Use for a demo.", "---", "## Rules", ...lines].join("\n"), files: [] });

describe("tests from a skill's own words", () => {
  it("fills a never-written test from the line that bans three button labels", () => {
    const pack = makeTests(deckSkill());
    const test = pack.tests.find((t) => t.n === 56)!;
    expect(test.kind).toBe("never-written");
    expect(test.targets.map((t) => t.name)).toEqual(["Submit", "OK", "Click here"]);
    expect(test.proof).toEqual({ state: "proven" });
    expect(brokenItems(test, [{ key: "cta", text: "Submit" }])).toEqual(["cta"]);
    expect(brokenItems(test, [{ key: "cta", text: "Send invite" }, { key: "note", text: "Submitted on Monday" }])).toEqual([]);
  });

  it("shows two lines that ban the same labels as sharing one test", () => {
    const pack = makeTests(deckSkill());
    const step = pack.tests.find((t) => t.n === 27)!;
    const promise = pack.tests.find((t) => t.n === 56)!;
    expect(step.sharesWith).toBe(promise.lineId);
    expect(promise.sharesWith).toBeUndefined();
    expect(runnable(pack, "never-written").map((t) => t.n)).toEqual([56]);
  });

  it("leaves a line with no test when no kind fits, and never forces one", () => {
    const pack = makeTests(deckSkill());
    const none = pack.noTest.map((l) => l.text);
    expect(none.some((t) => t.startsWith("Plain words a user would say"))).toBe(true);
    // The line says what an error reads. The "not" sits inside the quoted text, so nothing is banned.
    expect(none.some((t) => t.includes('reads "cause not confirmed"'))).toBe(true);
    expect(bannedTexts('An unknown cause reads "cause not confirmed" and then "ask engineering".')).toEqual([]);
  });

  it("counts every words-only line once: with a test or with none", () => {
    const anatomy = deckSkill();
    const pack = makeTests(anatomy);
    const words = pack.tests.filter((t) => t.heldBy === "words").length + pack.noTest.filter((l) => l.heldBy === "words").length;
    expect(words).toBe(anatomy.heldBy.words);
    expect(testsSummary(anatomy, pack).split("\n").slice(0, 4)).toEqual([
      "write-flow-copy   tests from the skill's own words",
      "Promises with a test: 8 of 43 (4 of 5 from the description, 4 of 38 lines in SKILL.md). The other 35 are not checked: 31 no check kind fits, so a person rates them; 3 only say when to load the skill; 1 from the description had a test whose proof failed.",
      "Words only              37 lines: 3 with a proven test · 0 dropped · 34 with no test",
      "Script, tool, template  1 line: 1 with a proven test · 0 dropped · 0 with no test",
    ]);
  });

  it("the promise count always shows its total, and a reason for every promise that is not checked", () => {
    const c = (lt: number, ln: number, dt: number, dn: number, why: Partial<PromiseCoverage["why"]>) => ({ tested: lt + dt, total: ln + dn, lines: { tested: lt, total: ln, unsorted: why.unsorted ?? 0 }, description: { tested: dt, total: dn }, why: { unsorted: 0, whenOnly: 0, judgment: 0, dropped: 0, descriptionDropped: 0, ...why } });
    expect(coverageLine(c(0, 29, 12, 12, { unsorted: 14, judgment: 15 }))).toBe("Promises with a test: 12 of 41 (12 of 12 from the description, 0 of 29 lines in SKILL.md). The other 29 are not checked: 15 no check kind fits, so a person rates them; 14 are unsorted: Rerunix can’t tell what they ask.");
    expect(coverageLine(c(0, 26, 0, 0, { unsorted: 20, whenOnly: 1, dropped: 5 }))).toBe("Promises with a test: 0 of 26 (the description names nothing to test, 0 of 26 lines in SKILL.md). The other 26 are not checked: 1 only says when to load the skill; 20 are unsorted: Rerunix can’t tell what they ask; 5 had a test whose proof failed.");
    expect(coverageLine(c(3, 3, 1, 1, {}))).toBe("Promises with a test: 4 of 4 (1 of 1 from the description, 3 of 3 lines in SKILL.md).");
    expect(coverageLine(c(0, 0, 0, 0, {}))).toBe("Promises with a test: none. The skill has no instruction line and its description names nothing to test.");
  });

  it("gives every fixture skill's untested promises a reason, and the reasons add up", () => {
    const dir = path.join(__dirname, "fixtures", "repo", ".claude", "skills");
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name, "SKILL.md");
      const anatomy = readAnatomy({ skillId: name, markdown: fs.readFileSync(file, "utf8") });
      const c = promiseCoverage(anatomy, makeTests(anatomy));
      const w = c.why;
      expect(w.unsorted + w.whenOnly + w.judgment + w.dropped + w.descriptionDropped, name).toBe(c.total - c.tested);
    }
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
    expect(JSON.stringify(makeTests(deckSkill()))).toBe(JSON.stringify(makeTests(deckSkill())));
    expect(makeTests(deckSkill()).hash).toMatch(/^[0-9a-f]{12}$/);
  });

  it('marks a test "line gone" when one word of its line changes, and the new pack has a new hash', () => {
    const before = makeTests(deckSkill());
    const changed = fs.readFileSync(deckFile, "utf8").replace('No button reads "Submit", "OK" or "Click here"', 'No button says "Submit", "OK" or "Click here"');
    const now = readAnatomy({ skillId: "write-flow-copy", markdown: changed, files: [] });
    const states = testStates(before, now);
    expect(states.find((s) => s.test.n === 56)!.state).toBe("line gone");
    expect(states.find((s) => s.test.n === 27)!.state).toBe("current");
    expect(makeTests(now).hash).not.toBe(before.hash);
  });

  it("loadTestPack wraps parseTests throws as not checked", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-load-"));
    const pack = makeTests(deckSkill());
    writeTests(pack, root);
    const bad = path.join(root, ".rerunix/tests", "write-flow-copy.json");
    fs.writeFileSync(bad, JSON.stringify({ ...pack, hash: "tampered0000" }, null, 2));
    expect(loadTestPack("write-flow-copy", pack.skillHash, root).ok).toBe(false);
    expect(() => loadTestPack("write-flow-copy", pack.skillHash, root)).not.toThrow();
  });

  it("fails the whole pack when a test is of a kind that is not on the list, or the pack was changed", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-tests-"));
    const pack = makeTests(deckSkill());
    const file = writeTests(pack, root);
    expect(path.relative(root, file)).toBe(path.join(".rerunix", "tests", "write-flow-copy.json"));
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

  const deck = (strings: string, errors: string) =>
    [
      "# UX Writing Copy Deck",
      "## Strings",
      "| Id | Screen | Element type | Copy | Limit | Longest realistic version | Approval needed | Status |",
      "|---|---|---|---|---|---|---|---|",
      strings,
      "## Errors",
      "| Id | Screen | Cause | Message | Next step offered | Shown where | Input kept |",
      "|---|---|---|---|---|---|---|",
      errors,
    ].join("\n");
  const goodDeck = deck(
    "| S01 | Invite | button | Send invite | 20 | Einladung senden | none | draft |",
    "| E01 | Invite | Address not valid | Check the address and try again. | Edit the address | beside field | yes |",
  );
  const table = (kind: string) => makeTests(deckSkill()).tests.find((t) => t.kind === kind)!;

  it("table shape: the skill's own template gives the tables and columns the output must have", () => {
    const test = table("table-shape");
    expect(test.n).toBe(34);
    expect(test.heldBy).toBe("template");
    expect(test.targets.map((t) => [t.name, t.columns?.length])).toEqual([["Strings", 8], ["Errors", 7]]);
    expect(test.strength).toBe("firm");
    expect(test.proof).toEqual({ state: "proven" });
    expect(runOnOutput(test, items(goodDeck))).toEqual({ pass: true, broken: [] });
    const noLimit = goodDeck.replace(" Limit |", "").replace("|---|---|---|---|---|---|---|---|", "|---|---|---|---|---|---|---|").replace(" 20 |", "");
    expect(runOnOutput(test, items(noLimit)).why).toContain("No table with the columns Id, Screen, Element type, Copy, Limit");
    expect(runOnOutput(test, items("Send invite", "Check the address.")).pass).toBe(false);
  });

  it("table shape: a table inside a fenced block is read, and column order is free", () => {
    const test = table("table-shape");
    expect(runOnOutput(test, items("```markdown\n" + goodDeck + "\n```")).pass).toBe(true);
  });

  it("cell value: a cell holds only the values the template lists for its column", () => {
    const test = table("cell-value");
    expect(test.n).toBe(34);
    expect(test.targets.map((t) => t.name)).toEqual(["Element type", "Approval needed", "Shown where", "Input kept"]);
    expect(test.targets[3].values).toEqual(["yes", "no"]);
    expect(test.proof).toEqual({ state: "proven" });
    expect(runOnOutput(test, items(goodDeck)).pass).toBe(true);
    const r = runOnOutput(test, items(goodDeck.replace("| beside field | yes |", "| in a toast | maybe |")));
    expect(r.pass).toBe(false);
    expect(r.why).toContain('"Shown where" holds a value that is not listed in 1 of 1 rows');
    expect(r.why).toContain('"Input kept"');
  });

  it("column filled: a line that asks every row for a column the template names", () => {
    const test = table("column-filled");
    expect(test.n).toBe(57);
    expect(test.heldBy).toBe("words");
    expect(test.targets.map((t) => t.name)).toEqual(["Limit", "Longest realistic version"]);
    expect(test.strength).toBe("proxy");
    expect(test.proof).toEqual({ state: "proven" });
    expect(runOnOutput(test, items(goodDeck)).pass).toBe(true);
    expect(runOnOutput(test, items(goodDeck.replace("| 20 |", "|  |"))).why).toBe('"Limit" is empty in 1 of 1 rows');
  });

  it("column filled: no test without a template table, or when the line names no whole column", () => {
    expect(makeTests(skill("- Every row has a limit and an owner.")).tests).toEqual([]);
    const withTable = skill("- Every row has an owner.", "", "## Output", "```markdown", "| Id | Limit |", "|---|---|", "| [id] | [limit] |", "```");
    expect(makeTests(withTable).tests.some((t) => t.kind === "column-filled")).toBe(false);
  });

  it("pair checks: table tests run only when an output holds a table, and one line can give two checks", () => {
    const pack = makeTests(deckSkill());
    const plain = pairChecks(pack, items("Send invite"), items("Submit"));
    expect(plain.some((c) => ["table-shape", "cell-value", "column-filled"].includes(c.kind!))).toBe(false);
    const checks = pairChecks(pack, items(goodDeck), items("Submit"));
    expect(checks.filter((c) => c.n === 34).map((c) => c.kind)).toEqual(["table-shape", "cell-value"]);
    const shape = checks.find((c) => c.kind === "table-shape")!;
    expect(shape.withSkill.pass).toBe(true);
    expect(shape.noSkill.pass).toBe(false);
  });

  it("sentence form: a line that asks every item to open with a verb flags the clear breaks only", () => {
    const test = one("- Every commit message starts with a verb in the imperative.");
    expect(test.kind).toBe("sentence-form");
    expect(test.strength).toBe("proxy");
    expect(test.proof).toEqual({ state: "proven" });
    const commands = items("Add tests", "fix(auth): handle expired tokens", "Close", "Bump version", "Group related fields");
    expect(runOnOutput(test, commands)).toEqual({ pass: true, broken: [] });
    expect(runOnOutput(test, items("Add tests", "Added tests", "Adding tests", "The new parser", "Fixes login")).broken).toEqual(["i2", "i3", "i4", "i5"]);
  });

  it("sentence form: no test for a line about one kind of thing, or one that says never", () => {
    expect(makeTests(skill("- Buttons start with a verb.")).tests).toEqual([]);
    expect(makeTests(skill("- Each title never starts with a verb.")).tests).toEqual([]);
    expect(one("- Start each bullet with an action verb.").kind).toBe("sentence-form");
    expect(one("- All headings are written in the imperative.").kind).toBe("sentence-form");
  });

  it("always written: a fallback, one choice of two, or a blank to fill is not a text the output always holds", () => {
    const named = (line: string) => makeTests(skill(line)).tests.filter((x) => x.kind === "always-written").flatMap((x) => x.targets.map((y) => y.name));
    expect(named('- Every deviation has a `Ruling:` line.')).toEqual(["Ruling:"]);
    expect(named('- Every recommendation has an owner, a decision or "[awaiting decision]".')).toEqual([]);
    expect(named('- Each component has `source: observed` or `source: inferred`.')).toEqual([]);
    expect(named('- Every row has all columns (use "—" when there is none).')).toEqual([]);
    expect(named('- Every theme has a count as "[n] of [N] participants".')).toEqual([]);
  });

  it("length limit: no test for a limit on one part, or for a floor", () => {
    const kinds = (line: string) => makeTests(skill(line)).tests.map((x) => x.kind);
    expect(kinds("- Every reply is under 60 words.")).toEqual(["length-limit"]);
    expect(kinds("- Use all caps only for short labels (at most 3 words).")).toEqual([]);
    expect(kinds("- Evidence: file paths and line numbers, at most 240 characters.")).toEqual([]);
    expect(kinds("- Below 45 characters: too short, the eye jumps lines.")).toEqual([]);
  });

  it("cell value: a cell that lists what to write is not a list of values to pick", () => {
    expect(listedValues("[yes, no]")).toEqual(["yes", "no"]);
    expect(listedValues("[label, button, helper]")).toEqual(["label", "button", "helper"]);
    expect(listedValues("[finding, source, date]")).toBeNull();
    expect(listedValues("[n, who]")).toBeNull();
    expect(listedValues("[flag, if any]")).toBeNull();
  });
});
