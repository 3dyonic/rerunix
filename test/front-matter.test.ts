import { describe, expect, it } from "vitest";
import { frontMatterFields, listingLength } from "../src/core/front-matter";

const by = (data: Record<string, unknown>) => Object.fromEntries(frontMatterFields(data).map((f) => [f.key, f]));

describe("front matter fields", () => {
  it("sorts each field into acted on, accepted, or never read", () => {
    const f = by({ name: "x", description: "y", "allowed-tools": "Read", license: "MIT", version: "1.0", tags: ["a"] });
    expect(f.name.status).toBe("acted-on");
    expect(f["allowed-tools"].status).toBe("acted-on");
    expect(f.license.status).toBe("accepted");
    expect(f.version).toEqual({ key: "version", status: "ignored" });
    expect(f.tags.status).toBe("ignored");
  });

  it("names the field a misspelt or borrowed key was meant to be", () => {
    const f = by({ tools: ["Read"], allowed_tools: "Read", "disable_model_invocation": true, "when-to-use": "x", triggers: "y", author: "z" });
    expect(f.tools.meant).toBe("allowed-tools");
    expect(f.allowed_tools.meant).toBe("allowed-tools");
    expect(f.disable_model_invocation.meant).toBe("disable-model-invocation");
    expect(f["when-to-use"].meant).toBe("when_to_use");
    expect(f.triggers.meant).toBe("when_to_use");
    expect(f.author.meant).toBeUndefined();
  });

  it("flags a value Claude Code will not use, and passes the near misses", () => {
    const bad = by({ "user-invocable": "sometimes", effort: "huge", context: "inline", agent: "Explore", metadata: "v2", compatibility: "x".repeat(501) });
    expect(bad["user-invocable"].problem).toMatch(/not true or false/);
    expect(bad.effort.problem).toMatch(/low, medium, high, xhigh, max/);
    expect(bad.context.problem).toMatch(/fork/);
    expect(bad.agent.problem).toMatch(/context: fork/);
    expect(bad.metadata.problem).toMatch(/not a map/);
    expect(bad.compatibility.problem).toMatch(/501 characters/);
    const good = by({ "user-invocable": "No", "disable-model-invocation": 1, effort: "High", context: "fork", agent: "Explore", background: false, metadata: { v: "2" }, compatibility: "x".repeat(500) });
    expect(Object.values(good).filter((f) => f.problem)).toEqual([]);
  });

  it("counts description and when_to_use together against what Claude sees, and answers the same twice", () => {
    expect(listingLength({ description: "a".repeat(1000), when_to_use: "b".repeat(536) })).toEqual({ chars: 1537, cut: 1 });
    expect(listingLength({ description: "a".repeat(1536) })).toEqual({ chars: 1536, cut: 0 });
    const d = { name: "x", tools: "Read", effort: "huge" };
    expect(JSON.stringify(frontMatterFields(d))).toBe(JSON.stringify(frontMatterFields(d)));
  });
});
