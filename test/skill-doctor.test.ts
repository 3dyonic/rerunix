import { describe, expect, it } from "vitest";
import { compareWithDoctor, doctorText, parseDoctorTable, type DoctorReport } from "../src/core/skill-doctor";
import type { SessionRead } from "../src/core/sessions";

// The shape Claude Code writes, with its color codes, cut to a few rows.
const TABLE = [
  "<local-command-stdout>\x1b[1mSkills loaded this session\x1b[22m",
  "",
  "\x1b[2m  skill                              source           context  7d tokens   uses  last used\x1b[22m",
  "\x1b[33m  never-used                         projectSettings     < 20          -     0×  never\x1b[39m",
  "  brief-writer                       projectSettings     ~170     114.6k     2×  today",
  "  old-skill                          projectSettings      ~90          -     2×  170 days",
  "  other-folder                       userSettings        ~330          -     1×  14 days",
  "",
  "\x1b[2m  context = this skill's one-line listing in the system prompt, included every turn\x1b[22m",
  "341 skills loaded but never invoked.</local-command-stdout>",
].join("\n");

const AT = "2026-12-10T18:00:00.000Z";
const report = (): DoctorReport => ({ file: "/logs/a.jsonl", line: 7, at: AT, cwd: "/repo", rows: parseDoctorTable(TABLE)! });
let n = 0;
const session = (id: string, startedAt: string, loads: { name: string; at?: string }[]): SessionRead =>
  ({
    id, file: `${id}.jsonl`, subagentFiles: [], startedAt, endedAt: startedAt, cwd: "/repo", models: [], versions: [], prompts: 1, skillsListed: [],
    events: loads.map((l) => ({ type: "skill-loaded", name: l.name, by: "claude", line: ++n, turn: 1, afterCompaction: false, ...(l.at ? { at: l.at } : {}) })),
  }) as unknown as SessionRead;

describe("skill doctor's table", () => {
  it("reads every row: listing, tokens, uses and last use", () => {
    expect(parseDoctorTable(TABLE)).toEqual([
      { skill: "never-used", source: "projectSettings", listing: { under: 20 }, tokens7d: null, uses: 0, lastDays: null },
      { skill: "brief-writer", source: "projectSettings", listing: { about: 170 }, tokens7d: 114600, uses: 2, lastDays: 0 },
      { skill: "old-skill", source: "projectSettings", listing: { about: 90 }, tokens7d: null, uses: 2, lastDays: 170 },
      { skill: "other-folder", source: "userSettings", listing: { about: 330 }, tokens7d: null, uses: 1, lastDays: 14 },
    ]);
  });

  it("reads nothing from a table in another shape, rather than part of it (near misses)", () => {
    expect(parseDoctorTable(TABLE.replace("7d tokens", "tokens"))).toBeNull();
    expect(parseDoctorTable(TABLE.replace("2×  today", "2 uses  today"))).toBeNull();
    expect(parseDoctorTable("Skills loaded this session\n\nnothing here")).toBeNull();
  });
});

describe("next to Rerunix's own count", () => {
  const sessions = [
    session("s1", "2026-12-10T09:00:00.000Z", [{ name: "brief-writer", at: "2026-12-10T09:05:00.000Z" }]),
    session("s2", "2026-12-10T10:00:00.000Z", [{ name: "plugin:brief-writer", at: "2026-12-10T10:01:00.000Z" }]),
    // Started 16 days before, loaded 14 days before: the day of the load counts, as skill doctor counts it.
    session("s3", "2026-11-24T10:00:00.000Z", [{ name: "other-folder", at: "2026-11-26T02:35:00.000Z" }]),
    // After the report: not counted.
    session("s4", "2026-12-10T19:00:00.000Z", [{ name: "never-used", at: "2026-12-10T19:01:00.000Z" }]),
  ];

  it("agrees where the counts match, and names a fixed cause where they don't", () => {
    const c = compareWithDoctor(report(), sessions, { allFolders: true });
    expect(c.rows.map((r) => [r.skill, r.agree, r.cause ?? ""])).toEqual([
      ["never-used", true, ""],
      ["brief-writer", true, ""],
      ["old-skill", false, "older than the logs"],
      ["other-folder", true, ""],
    ]);
    expect(c.read.oldestDays).toBe(16);
    expect(c.never).toEqual({ doctor: 1, rerunix: 2, same: false });
  });

  it("with only this repo read, the other folders come first; a count Rerunix has more of is not explained (near misses)", () => {
    const repo = compareWithDoctor(report(), sessions.slice(0, 2), { allFolders: false });
    expect(repo.rows.filter((r) => !r.agree).map((r) => [r.skill, r.cause])).toEqual([
      ["old-skill", "other folders not read"],
      ["other-folder", "other folders not read"],
    ]);
    const extra = compareWithDoctor(report(), [...sessions, session("s5", "2026-12-10T11:00:00.000Z", [{ name: "brief-writer", at: "2026-12-10T11:00:00.000Z" }])], { allFolders: true });
    expect(extra.rows.find((r) => r.skill === "brief-writer")?.cause).toBe("not explained");
  });

  it("shows the listing and a full load side by side, never compared", () => {
    const text = doctorText(compareWithDoctor(report(), sessions, { allFolders: true, loadTokens: new Map([["brief-writer", 2584]]) })).join("\n");
    expect(text).toContain("listing about 170 tokens every turn; 114,600 tokens over 7 days");
    expect(text).toContain("a full load is about 2,584 tokens");
    expect(text).toContain("shown, not compared");
  });
});

describe("the same answer from every door", () => {
  it("the MCP tool and the API say not allowed before the person allows reading sessions", async () => {
    const { callTool, MCP_TOOLS } = await import("../src/mcp/tools");
    expect(MCP_TOOLS.map((t) => t.name)).toContain("get_skill_doctor");
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-doc-"));
    const r = callTool("get_skill_doctor", {}, "real", dir) as { data: { state: string } };
    expect(r.data.state).toBe("not-allowed");
  });
});
