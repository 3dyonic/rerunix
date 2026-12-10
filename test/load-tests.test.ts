import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { descriptionTests } from "../src/core/description-tests";
import { LOAD_TURNS, gradeLoadRuns, loadCommand, loadGradeText, planLoadRuns, readLoadRuns } from "../src/core/load-tests";
import { readSessions } from "../src/core/sessions";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "rx-load-"));
const description = 'Reviews a dashboard. Use when someone says "review this dashboard", "is this chart clear", or "what\'s wrong with my KPIs".';
const skill = { id: "dash-review", name: "dash-review", tests: descriptionTests(description, "dash-review") };

/** A made-up log for one run: the person's prompt, then what Claude did on the first turn. */
function logOf(dir: string, sessionId: string, loads: string | null) {
  const row = (o: object) => JSON.stringify({ sessionId, cwd: "/fixture/repo", timestamp: "2026-12-10T10:00:00Z", ...o });
  const rows = [row({ type: "user", message: { role: "user", content: "made-up words" } })];
  if (loads) rows.push(row({ type: "assistant", message: { role: "assistant", model: "claude-sonnet-5-5", content: [{ type: "tool_use", id: "t1", name: "Skill", input: { skill: loads } }] } }));
  rows.push(row({ type: "assistant", message: { role: "assistant", model: "claude-sonnet-5-5", content: [{ type: "text", text: "Here is what I see." }] } }));
  fs.mkdirSync(path.join(dir, "p"), { recursive: true });
  fs.writeFileSync(path.join(dir, "p", `${sessionId}.jsonl`), rows.join("\n"));
}

describe("load tests: printed for the person, graded from the logs", () => {
  it("plans one run per proven test, keeps it on a second plan, and prints a safe command", () => {
    const root = tmp();
    const runs = planLoadRuns(root, [skill]);
    expect(runs.map((r) => r.prompt)).toEqual(["review this dashboard", "is this chart clear", "what's wrong with my KPIs"]);
    expect(planLoadRuns(root, [skill]).map((r) => r.sessionId)).toEqual(runs.map((r) => r.sessionId));
    expect(readLoadRuns(root)).toHaveLength(3);
    // A run saved before the cap was recorded reads as one turn, and a new plan gives it a fresh run.
    const file = path.join(root, ".rerunix", "load-runs.json");
    fs.writeFileSync(file, JSON.stringify(readLoadRuns(root).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "turns")))));
    expect(readLoadRuns(root).every((r) => r.turns === 1)).toBe(true);
    const again = planLoadRuns(root, [skill]);
    expect(again.every((r) => r.turns === LOAD_TURNS && !runs.some((o) => o.sessionId === r.sessionId))).toBe(true);
    expect(readLoadRuns(root)).toHaveLength(6);
    expect(loadCommand(runs[2])).toBe(`claude -p --session-id ${runs[2].sessionId} --permission-mode plan --max-turns 2 'what'\\''s wrong with my KPIs'`);
  });

  it("finds each run by its session id: loaded, a rival loaded, nothing loaded, not run yet", () => {
    const root = tmp();
    const [a, b, c, d] = planLoadRuns(root, [{ ...skill, tests: [...skill.tests, { ...skill.tests[0], id: "d9", prompt: "check my dashboard" }] }]);
    const logs = tmp();
    logOf(logs, a.sessionId, "dash-review");
    logOf(logs, b.sessionId, "chart-critique");
    logOf(logs, c.sessionId, null);
    const grades = gradeLoadRuns([a, b, c, d], readSessions({ root: "/fixture/repo", dir: logs }));
    expect(grades.map((g) => g.state)).toEqual(["loaded", "not-loaded", "not-loaded", "not-run"]);
    expect(grades[1]).toMatchObject({ why: "Claude loaded chart-critique instead." });
    expect(grades[2]).toMatchObject({ why: "Claude loaded no skill." });
    expect(loadGradeText(grades).split("\n")[0]).toBe("Load tests: 3 of 4 run. Claude loaded the skill in 1 of 3.");
    expect(loadGradeText(grades)).toContain(`"is this chart clear"  (2 turns)  not loaded: Claude loaded chart-critique instead.`);
    expect(loadGradeText(grades)).toContain("not loaded: Claude loaded no skill within 2 turns.");
  });

  it("a session from another run, with the same words, is not taken for this one", () => {
    const root = tmp();
    const [a] = planLoadRuns(root, [skill]);
    const logs = tmp();
    logOf(logs, "6f1c2d4e-0000-4000-8000-000000000001", "dash-review");
    expect(gradeLoadRuns([a], readSessions({ root: "/fixture/repo", dir: logs }))[0].state).toBe("not-run");
  });

  it("a stay-out run passes when Claude leaves the skill alone, and fails when it loads it", () => {
    const root = tmp();
    const stays = descriptionTests(`${description} Not for chart palettes (use color-system).`, "dash-review").filter((t) => t.kind === "skill-stays-out");
    const [a] = planLoadRuns(root, [{ ...skill, tests: stays }]);
    const [b] = planLoadRuns(tmp(), [{ ...skill, tests: stays }]);
    const logs = tmp();
    logOf(logs, a.sessionId, "color-system");
    logOf(logs, b.sessionId, "dash-review");
    const grades = gradeLoadRuns([a, b], readSessions({ root: "/fixture/repo", dir: logs }));
    expect(grades.map((g) => g.state)).toEqual(["stayed-out", "loaded-anyway"]);
    expect(loadGradeText(grades).split("\n")[0]).toBe("Load tests: 2 of 2 run. It left the skill alone in 1 of 2 the description rules out.");
    expect(loadGradeText(grades)).toContain('dash-review (should stay out)  "chart palettes"  (2 turns)  left alone: Claude loaded color-system.');
  });
});
