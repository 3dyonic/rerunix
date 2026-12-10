import { describe, expect, it } from "vitest";
import { descriptionTests, loadResult, proveLoad, unfit, proveStayOut, ruledOut, stayOutResult } from "../src/core/description-tests";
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

  it("stay-out tests: each case the description rules out, with where it sends it", () => {
    expect(ruledOut("Reviews forms. Not for UI copy (use Righter) and not for GTM page structure (use gtm-positioning), though it writes the sections.")).toEqual([
      { prompt: "UI copy", instead: "Righter" },
      { prompt: "GTM page structure", instead: "gtm-positioning" },
    ]);
    expect(ruledOut("For visual finish use ui-polish, for behavior and states use ux-check; for copy use ux-writing.")).toEqual([
      { prompt: "visual finish", instead: "ui-polish" },
      { prompt: "behavior and states", instead: "ux-check" },
      { prompt: "copy", instead: "ux-writing" },
    ]);
    expect(ruledOut("Does NOT cover Lambda, ECS/Fargate, or IAM policy authoring.").map((r) => r.prompt)).toEqual(["Lambda", "ECS/Fargate", "IAM policy authoring"]);
    // "or" with no comma joins one case: "resolving or reopening a finding" stays whole.
    expect(ruledOut("Not for resolving or reopening a finding, nor for a project's documents.").map((r) => r.prompt)).toEqual(["resolving or reopening a finding", "a project's documents"]);
    // Near misses: an example of the item before, advice, "rather than", a "for" sentence with no skill to send to.
    expect(ruledOut("Do not use it to answer a question about the code, such as what an attacker can reach.").map((r) => r.prompt)).toEqual(["answer a question about the code"]);
    expect(ruledOut("Do NOT use for MSK questions, prefer specific skills.").map((r) => r.prompt)).toEqual(["MSK questions"]);
    expect(ruledOut("Gives feedback grounded in principles rather than opinion.")).toEqual([]);
    expect(ruledOut("For teams who ship weekly, it keeps the log short.")).toEqual([]);
    const tests = descriptionTests('Reviews dashboards. Use when someone says "review this dashboard". Not for chart palettes (use color-system), or EC2.', "dash-review");
    expect(tests.map((t) => [t.id, t.kind, t.prompt, t.instead ?? "", t.proof.state])).toEqual([
      ["d1", "skill-loads", "review this dashboard", "", "proven"],
      ["d2", "skill-stays-out", "chart palettes", "color-system", "proven"],
      ["d3", "skill-stays-out", "EC2", "", "dropped"],
    ]);
  });

  it("a stay-out run passes unless Claude itself loads the skill on the first request", () => {
    const at = (name: string, more: object = {}) => ({ type: "skill-loaded" as const, name, by: "claude" as const, line: 4, turn: 1, afterCompaction: false, ...more });
    expect(stayOutResult("dash-review", [])).toEqual({ pass: true, proof: "Claude loaded no skill." });
    expect(stayOutResult("dash-review", [at("color-system")])).toEqual({ pass: true, proof: "Claude loaded color-system." });
    expect(stayOutResult("dash-review", [at("kit:dash-review")]).pass).toBe(false);
    expect(stayOutResult("dash-review", [at("dash-review", { turn: 2 })]).pass).toBe(true);
    expect(stayOutResult("dash-review", [at("dash-review", { agent: "helper" })]).pass).toBe(true);
    expect(proveStayOut("dash-review")).toEqual({ state: "proven" });
  });
});
