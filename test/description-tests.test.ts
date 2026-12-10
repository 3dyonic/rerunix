import { describe, expect, it } from "vitest";
import { descriptionTests, loadResult, proveLoad, unfit } from "../src/core/description-tests";
import { makeTests, parseTests } from "../src/core/line-tests";
import { readAnatomy } from "../src/core/anatomy";
import type { SessionEvent } from "../src/core/sessions";

const loaded = (name: string, more: Partial<SessionEvent> = {}): SessionEvent => ({ type: "skill-loaded", name, by: "claude", line: 4, turn: 1, afterCompaction: false, ...more }) as SessionEvent;

describe("tests written from the description", () => {
  const d = 'Writes interface copy. Use when the user asks to write microcopy or fix error messages. Triggers: "check my button labels", "write microcopy", "dashboards".';

  it("makes one test per trigger phrase and per job, and merges the same words", () => {
    const tests = descriptionTests(d, "ux-copy");
    expect(tests.map((t) => [t.prompt, t.from])).toEqual([
      ["check my button labels", ["trigger"]],
      ["write microcopy", ["trigger", "job"]],
      ["dashboards", ["trigger"]],
      ["Fix error messages", ["job"]],
    ]);
    expect(tests.map((t) => t.proof.state)).toEqual(["proven", "proven", "dropped", "proven"]);
    expect(tests[0].checks).toBe('A person sends "check my button labels". Claude loads ux-copy in answer to it.');
  });

  it("drops words that can't make a fair test, and keeps near misses", () => {
    expect(unfit("/ux-copy", "ux-copy")).toMatch(/slash command/);
    expect(unfit("ux-copy", "ux-copy")).toMatch(/own name/);
    expect(unfit("run ux-copy", "ux-copy")).toMatch(/names the skill itself/);
    expect(unfit("dashboard", "ux-copy")).toMatch(/One word/);
    expect(unfit("write tests for", "ux-copy")).toMatch(/unfinished/);
    expect(unfit("review the", "ux-copy")).toMatch(/unfinished/);
    // A whole question that ends on "for", a longer name, a request that ends on "this": all kept.
    expect(unfit("what is this prototype for", "ux-copy")).toBeNull();
    expect(unfit("run ux-copy-pro", "ux-copy")).toBeNull();
    expect(unfit("diagnose this", "ux-copy")).toBeNull();
  });

  it("passes only when Claude itself loaded the skill in answer to the first prompt", () => {
    expect(loadResult("ux-copy", [loaded("ux-copy")])).toEqual({ pass: true, proof: "line 4: Claude loaded ux-copy" });
    expect(loadResult("ux-copy", [loaded("my-plugin:ux-copy")]).pass).toBe(true);
    expect(loadResult("ux-copy", [loaded("copy-review")])).toEqual({ pass: false, why: "Claude loaded copy-review instead." });
    expect(loadResult("ux-copy", [])).toEqual({ pass: false, why: "Claude loaded no skill." });
    expect(loadResult("ux-copy", [loaded("ux-copy", { by: "person" })]).why).toMatch(/person loaded the skill by name/);
    expect(loadResult("ux-copy", [loaded("ux-copy-pro")]).pass).toBe(false);
    expect(loadResult("ux-copy", [loaded("ux-copy", { turn: 2 })]).pass).toBe(false);
    expect(loadResult("ux-copy", [loaded("ux-copy", { agent: "helper" })]).pass).toBe(false);
    expect(proveLoad("ux-copy")).toEqual({ state: "proven" });
  });

  it("is part of the test pack and its hash, and gives the same pack twice", () => {
    const md = `---\nname: ux-copy\ndescription: '${d}'\n---\n\n## Rules\n\n- Never write "Click here".\n`;
    const pack = makeTests(readAnatomy({ skillId: "ux-copy", markdown: md }), "ux-copy");
    expect(pack.fromDescription).toHaveLength(4);
    expect(JSON.stringify(makeTests(readAnatomy({ skillId: "ux-copy", markdown: md }), "ux-copy"))).toBe(JSON.stringify(pack));
    expect(parseTests(JSON.stringify(pack)).fromDescription).toEqual(pack.fromDescription);
    const changed = { ...pack, fromDescription: pack.fromDescription.slice(1) };
    expect(() => parseTests(JSON.stringify(changed))).toThrow(/changed after it was made/);
  });
});
