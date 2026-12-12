/**
 * Flagging a line from a chat card: one record with the skill, the line and the time; the card shows the flag;
 * the app's pages read the same record. Sample data shows the line but cannot be flagged.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { answerSessionLogs } from "../src/core/config";
import { snapshot } from "../src/core/data";
import { flagLine, flagOf, readFlags } from "../src/core/flags";
import { observedUse } from "../src/core/real-use";
import { scan, writeScan } from "../src/core/scan";
import { cardView, flagAnswer, toolAnswer } from "../src/mcp/answer";
import { lineToShow, lineView } from "../src/mcp/card-views";

const FIXTURES = path.join(__dirname, "fixtures");
const NOW = new Date("2030-01-01T00:00:00Z");

function copyLogs(from: string, to: string, repo: string) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, e.name);
    const dst = path.join(to, e.name);
    if (e.isDirectory()) copyLogs(src, dst, repo);
    else fs.writeFileSync(dst, fs.readFileSync(src, "utf8").replaceAll("/fixture/repo", repo));
  }
}

describe("a line in the card, from sample data", () => {
  const s = snapshot("sample");
  const o = observedUse(s, s.observed[0].skillId)!;
  const skill = s.skills.find((k) => k.id === o.skillId)!;

  it("picks the line broken most, then skipped most, when none is named", () => {
    const l = lineToShow(o)!;
    const worst = Math.max(...o.lines.map((x) => x.counts.broken));
    expect(l.counts.broken).toBe(worst);
  });

  it("shows a skipped line as the frame does: the words, the main state with its sample size, the rest, the proof", () => {
    const l = o.lines.find((x) => x.lineId === "o21")!;
    const v = lineView({ id: skill.id, name: skill.name }, o, l, null, null, false);
    expect(v.title).toBe(`${skill.name} · line ${l.n}`);
    expect(v.meta).toBe(`${l.kind.charAt(0).toUpperCase() + l.kind.slice(1)} · read from 7 sessions in this repo`);
    expect(v.quote).toBe(l.text);
    expect(v.facts?.badge).toEqual({ tone: "warning", word: "Skipped in 2 of 7" });
    expect(v.facts?.rest).toMatch(/^Followed in 5 · last skipped \d{1,2} [A-Z][a-z]{2}(, turn \d+)?$/);
    expect(v.proof).toBe("Proof: in those 2 sessions the log has no such command.");
    expect(v.text).toMatch(new RegExp(`^${skill.name} line ${l.n} \\(.+\\): skipped in 2 of 7 sessions, followed in 5\\. Proof: in those 2 sessions the log has no such command\\. Open it in the app to see each session\\.$`));
    expect(v.appPath).toBe(`/skills/${skill.id}/anatomy/lines/o21`);
    expect(v.appLabel).toBe(`Open line ${l.n} in the app`);
    // Sample data is not the person's repo, so there is nothing of theirs to flag.
    expect(v.flag).toBeUndefined();
  });

  it("names left-out sessions with the reason", () => {
    const v = cardView("line", skill.id, "sample", undefined, "o21")!;
    expect(v.notChecked).toEqual(o.notJudged.map((x) => expect.stringMatching(new RegExp(`^${x.sessions} sessions?, because the `))));
  });

  it("refuses to flag a line of sample data", () => {
    const r = flagAnswer(skill.id, "o21", "sample", fs.mkdtempSync(path.join(os.tmpdir(), "rx-flag-sample-")));
    expect(r.isError).toBe(true);
  });
});

describe("flagging a line on a real repo", () => {
  const env = { ...process.env };
  let repo = "";
  beforeEach(() => {
    repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "rx-flag-")));
    fs.cpSync(path.join(FIXTURES, "repo"), repo, { recursive: true, filter: (f) => !f.includes(".rerunix") });
    const logs = fs.mkdtempSync(path.join(os.tmpdir(), "rx-flag-logs-"));
    copyLogs(path.join(FIXTURES, "sessions", "-fixture-repo"), path.join(logs, "-repo"), repo);
    Object.assign(process.env, { RERUNIX_CLAUDE_HOME: "off", RERUNIX_SESSIONS_DIR: logs, RERUNIX_ROOT: repo });
    // The skill files are dated before the test sessions, as a skill is that has not changed since they ran.
    for (const f of fs.readdirSync(repo, { recursive: true }) as string[]) if (f.endsWith("SKILL.md")) fs.utimesSync(path.join(repo, f), new Date("2020-01-01"), new Date("2020-01-01"));
    writeScan(scan(repo, NOW), repo);
    answerSessionLogs(true, repo, NOW);
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it("get_real_use carries the line card, and the card offers the flag", () => {
    const a = toolAnswer("get_real_use", { id: "pdes-ux-writing" }, "real", repo) as { content: { text: string }[]; structuredContent?: { card: { view: string; flag?: { at: string | null } } } };
    expect(a.structuredContent?.card.view).toBe("line");
    expect(a.structuredContent?.card.flag).toEqual({ skill: "pdes-ux-writing", line: expect.any(String), at: null });
    expect(JSON.parse(a.content[0].text)).toMatchObject({ data: { state: "seen" } });
  });

  it("writes one record with the skill, the line and the time, and the card shows it", () => {
    const line = (cardView("line", "pdes-ux-writing", "real", repo) as { id: string }).id;
    const r = flagAnswer("pdes-ux-writing", line, "real", repo) as { structuredContent?: { card: { flag: { at: string }; text: string } } };
    const flags = readFlags(repo);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ skill: "pdes-ux-writing", line, at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) });
    expect(Object.keys(flags[0]).sort()).toEqual(["at", "line", "n", "skill", "text"]);
    expect(r.structuredContent?.card.flag.at).toBe(flags[0].at);
    expect(r.structuredContent?.card.text).toContain("You flagged this line on ");
    // The app's line page and list read the same record.
    expect(flagOf("pdes-ux-writing", line, repo)).toEqual(flags[0]);
    // A second flag adds nothing.
    flagAnswer("pdes-ux-writing", line, "real", repo);
    expect(readFlags(repo)).toHaveLength(1);
  });

  it("refuses a line the skill does not have, and writes nothing", () => {
    expect(flagAnswer("pdes-ux-writing", "no-such-line", "real", repo).isError).toBe(true);
    expect(readFlags(repo)).toEqual([]);
  });
});

describe("the flag store", () => {
  it("keeps the first record of a line, and reads a broken file as no flags", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-flags-"));
    const a = flagLine({ skill: "s", line: "l1", n: 4, text: "Run it." }, root, new Date("2030-01-01T00:00:00Z"));
    flagLine({ skill: "s", line: "l1", n: 4, text: "Run it." }, root, new Date("2030-02-01T00:00:00Z"));
    expect(readFlags(root)).toEqual([a]);
    fs.writeFileSync(path.join(root, ".rerunix", "flags.json"), "{not json");
    expect(readFlags(root)).toEqual([]);
  });
});
