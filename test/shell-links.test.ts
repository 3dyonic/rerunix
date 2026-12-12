import { describe, expect, it } from "vitest";
import { moreLinks } from "../components/shell/links";
import { snapshot } from "../src/core/data";

describe("the sidebar's More links", () => {
  it("leave Impact out when it has no data, as on a real repo today", () => {
    expect(moreLinks({ impact: null }).map((l) => l.label)).toEqual(["Test runs", "Sources", "Local MCP"]);
  });

  it("show Impact when there is data to show, as in the sample", () => {
    const s = snapshot("sample");
    expect(s.impact).not.toBeNull();
    expect(moreLinks(s).map((l) => l.label)).toContain("Impact");
  });
});
