import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { doingVerb, isStatement, jobInOpening, jobKey, jobsInSentence, phraseJob } from "../src/core/job-phrases";
import { claimedJobs, scan } from "../src/core/scan";

const titles = (description: string, body = "") => claimedJobs(description, body, "x").map((j) => j.title);

/** Descriptions written for this test in the shapes real skills use: plain sentences, lists, "This includes", openings. */
const SHAPES: [string, string[]][] = [
  ["Use this skill when the user asks to write release notes, draft a changelog, or summarise a sprint.", ["Write release notes", "Draft changelog", "Summarise sprint"]],
  ["Builds charts from data. Use when users request creating charts using code, bar charts, or heat maps.", ["Create charts", "Create bar charts", "Create heat maps"]],
  ["Use this skill whenever the user wants to create, read, edit, or convert slide decks (.deck files).", ["Create slide decks", "Read slide decks", "Edit slide decks", "Convert slide decks"]],
  ["Use this skill for anything with invoices. This includes reading or extracting totals from invoices, merging several invoices into one, and rotating pages.", ["Read totals from invoices", "Extract totals from invoices", "Merge several invoices into one", "Rotate pages"]],
  ["Use when the user asks to style reports with a theme. There are ten themes.", ["Style reports"]],
  ["Guide for creating high-quality command line tools (CLIs) that people can script. Use when building command line tools to wrap an API.", ["Build command line tools"]],
  ["Use when the user asks to create multi-page dashboards using modern web technology.", ["Create multi-page dashboards"]],
  ["Use when the user asks to write all kinds of status updates, in the formats my company likes.", ["Write status updates"]],
  ["Toolkit for interacting with local apps. Supports verifying page behaviour, debugging layout, and capturing screenshots.", ["Verify page behaviour", "Debug layout", "Capture screenshots"]],
  ["Use when the user asks to apply the house colours and type to any artifact.", ["Apply house colours"]],
  ["You should use this skill when the user asks to create a poster, piece of art, or other static piece.", ["Create poster", "Create piece of art"]],
  ["Reference for the billing API: ids, prices, limits and errors.", []],
  ["Use it when brand colours or style guidelines apply.", []],
  ["Replace with description of the skill and when it should be used.", []],
];

describe("jobs as people really write them", () => {
  for (const [description, want] of SHAPES) {
    it(description.slice(0, 70), () => expect(titles(description)).toEqual(want));
  }

  it("does not treat quoted Use for / Use when lists as jobs", () => {
    expect(titles('Use for "fix a", "fix b", "fix c".')).toEqual([]);
    expect(titles('Use when "fix my error messages" or "write empty states".')).toEqual([]);
  });

  it("reads a verb in any of its forms, and nothing that is not a deed", () => {
    expect(["creating", "creates", "merging", "summarises", "applies"].map(doingVerb)).toEqual(["create", "create", "merge", "summarise", "apply"]);
    expect(doingVerb("guidelines")).toBeNull();
    // A past form describes a thing ("generated code"); it is not a deed.
    expect(doingVerb("created")).toBeNull();
    expect(phraseJob("the user wants to tidy things")).toBeNull();
    expect(phraseJob("create it")).toBeNull();
    expect(phraseJob("style guidelines")).toBeNull();
    expect(phraseJob("to style a report")?.title).toBe("Style report");
  });

  it("drops a quote that states something, keeps one that asks for something", () => {
    expect(isStatement("Nobody remembers why")).toBe(true);
    expect(isStatement("Principles are platitudes")).toBe(true);
    expect(isStatement("fix my error messages")).toBe(false);
    expect(isStatement("better button labels")).toBe(false);
    expect(titles("Use when the user asks to write a design principle.")).toEqual(["Write design principle"]);
  });

  it("lets a list piece borrow the verb only when it is plainly a thing", () => {
    expect(titles("Use when the user wants to create spreadsheets, dashboards, or PDFs.")).toEqual(["Create spreadsheets", "Create dashboards", "Create PDFs"]);
    expect(titles("Use when reviewing motion, or copy that is janky, vague, or excessive.")).toEqual(["Review motion"]);
    expect(titles("Use to add transitions, or when motion feels slow.")).toEqual(["Add transitions"]);
  });

  it("reads bullets under a When to use heading", () => {
    expect(titles("Helps with data.", "## When to use\n- The user asks to clean a messy spreadsheet\n- Charts are involved\n\n## Steps\n- Run the tool\n")).toEqual(["Clean messy spreadsheet"]);
  });

  it("caps jobs read from plain sentences at six", () => {
    expect(titles("Use when the user asks to fix forms, fix tables, fix charts, fix menus, fix dialogs, fix buttons, fix tabs, or fix lists.")).toHaveLength(6);
  });

  it("matches two phrasings of one job on a key", () => {
    expect(jobKey("Write the release notes")).toBe(jobKey("Writing release note"));
    expect(jobKey("Fix my error messages")).toBe("fix-error-message");
    expect(jobsInSentence("Nothing here names a job.")).toEqual([]);
    expect(jobInOpening("Reference for the billing API.")).toBeNull();
  });

  it("puts two skills that say one job in different words on the same job", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-jobs-"));
    const skill = (name: string, description: string) => {
      const dir = path.join(root, ".claude/skills", name);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n# ${name}\n`);
    };
    skill("alpha", "Use when the user asks to write release notes.");
    skill("beta", "Use this skill when the user asks to write the release notes, draft a changelog, or tag a version.");
    const r = scan(root);
    const shared = r.jobs.filter((j) => j.claims.length > 1);
    expect(shared.map((j) => j.id)).toEqual(["write-release-notes"]);
    expect(shared[0].claims.map((c) => c.skillId).sort()).toEqual(["alpha", "beta"]);
    for (const s of r.skills) for (const id of s.jobIds) expect(r.jobs.some((j) => j.id === id)).toBe(true);
  });
});

describe("a job for every skill", () => {
  it("puts every skill in the sample repo in a job or in No job found yet, never both", async () => {
    const { NO_JOB_WHY, skillsWithNoJob } = await import("../src/core/data");
    const r = scan(path.join(__dirname, "fixtures", "repo"));
    const none = skillsWithNoJob(r);
    const inJobs = new Set(r.jobs.flatMap((j) => j.claims.map((c) => c.skillId)));
    expect(inJobs.size + none.length).toBe(r.skills.length);
    for (const n of none) expect(inJobs.has(n.skillId)).toBe(false);
    expect(none.find((n) => n.skillId === "broken-skill")?.why).toBe(NO_JOB_WHY.unreadable);
    expect(none.find((n) => n.skillId === "no-jobs")?.why).toBe(NO_JOB_WHY.unnamed);
  });

  it("reads the job from the first sentence when the description has no Use when list", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-opening-"));
    const dir = path.join(root, ".claude/skills/canvas");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "SKILL.md"), "---\nname: canvas\ndescription: Toolkit for styling artifacts. It ships a theme file.\n---\n# canvas\n");
    const r = scan(root);
    expect(r.jobs.map((j) => j.title)).toEqual(["Style artifacts"]);
    expect(r.skills[0].jobIds).toEqual([r.jobs[0].id]);
  });
});
