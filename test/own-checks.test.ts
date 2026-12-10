import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ownCheckKind, ownChecks, ownChecksLine } from "../src/core/own-checks";

describe("the checks a skill brings in its own folder", () => {
  it("knows each kind by its name and place, and leaves near misses out", () => {
    expect(ownCheckKind("scripts/check-voice.mjs")).toBe("check script");
    expect(ownCheckKind("scripts/validate_agent.sh")).toBe("check script");
    expect(ownCheckKind("evals/cases.json")).toBe("eval cases");
    expect(ownCheckKind("evals/trigger_eval.json")).toBe("eval cases");
    expect(ownCheckKind("EVALS.md")).toBe("eval cases");
    expect(ownCheckKind("scripts/tests/test_tokens.py")).toBe("script test");
    expect(ownCheckKind("scripts/grid.test.mjs")).toBe("script test");
    expect(ownCheckKind("scripts/check-fields.test.mjs")).toBe("script test");
    expect(ownCheckKind("data/chart-spec.schema.json")).toBe("output shape");
    // Near misses: "eval" inside another word, "cases" in a reference page, a check to copy, code in an evals folder.
    expect(ownCheckKind("data/retrieval-index.json")).toBeNull();
    expect(ownCheckKind("references/model-evaluation.md")).toBeNull();
    expect(ownCheckKind("references/compute-decision-edge-cases.md")).toBeNull();
    expect(ownCheckKind("examples/validate-write.sh")).toBeNull();
    expect(ownCheckKind("templates/check.py")).toBeNull();
    expect(ownCheckKind("evals/__init__.py")).toBeNull();
    expect(ownCheckKind("scripts/checkout.py")).toBeNull();
    expect(ownCheckKind("scripts/run_eval.py")).toBeNull();
  });

  it("says which check scripts SKILL.md points Claude at, by path or by a file name no other file shares", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-own-"));
    const put = (rel: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), "x");
    };
    ["scripts/check-voice.mjs", "scripts/lint-glsl.mjs", "assets/layout/check.mjs", "assets/backgrounds/check.mjs", "evals/cases.json", "scripts/tests/test_a.py", "examples/validate.sh"].forEach(put);
    const md = "Run `node scripts/check-voice.mjs` and then `assets/layout/check.mjs`. Each check.mjs prints its findings.";
    const found = ownChecks(dir, md);
    expect(found.map((c) => [c.kind, c.path, c.named])).toEqual([
      ["check script", "assets/backgrounds/check.mjs", false],
      ["check script", "assets/layout/check.mjs", true],
      ["check script", "scripts/check-voice.mjs", true],
      ["check script", "scripts/lint-glsl.mjs", false],
      ["eval cases", "evals/cases.json", false],
      ["script test", "scripts/tests/test_a.py", false],
    ]);
    expect(ownChecksLine(found)).toBe(
      "Brings its own checks: 2 check scripts it tells Claude to run (assets/layout/check.mjs, scripts/check-voice.mjs); 2 check scripts SKILL.md never names (assets/backgrounds/check.mjs, scripts/lint-glsl.mjs); 1 file of eval cases (evals/cases.json); 1 test of its own scripts. Rerunix lists them and does not run them.",
    );
    expect(ownChecksLine([])).toBeNull();
  });
});
