import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CLAUDE_SKILLS_LABEL, answerRoot, desktopDir, desktopSkillDirs, isProject, prepareChatHome } from "../src/mcp/home";
import { readConfig } from "../src/core/config";
import { readScan } from "../src/core/scan";

const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));

/** A Claude Desktop folder with one account's skills, as Desktop keeps them. */
function desktop() {
  const dir = tmp("rx-desktop-");
  const skills = path.join(dir, "local-agent-mode-sessions", "skills-plugin", "org", "account", "skills");
  for (const name of ["docx", "morning"]) {
    fs.mkdirSync(path.join(skills, name), { recursive: true });
    fs.writeFileSync(path.join(skills, name, "SKILL.md"), `---\nname: ${name}\ndescription: Use when the user asks to write a ${name} file.\n---\n\n# ${name}\n`);
  }
  fs.mkdirSync(path.join(dir, "local-agent-mode-sessions", "skills-plugin", "org", ".aside"), { recursive: true });
  return { dir, skills };
}

describe("Rerunix in Claude chat: no project, no folder to set", () => {
  it("finds the skills Claude Desktop keeps for the person's account", () => {
    const d = desktop();
    expect(desktopSkillDirs(d.dir)).toEqual([d.skills]);
    expect(desktopSkillDirs(tmp("rx-none-"))).toEqual([]);
  });

  it("knows Claude Desktop's folder on each platform", () => {
    expect(desktopDir("/Users/a", "darwin")).toBe("/Users/a/Library/Application Support/Claude");
    expect(desktopDir("/home/a", "linux", {})).toBe("/home/a/.config/Claude");
    expect(desktopDir("C:/Users/a", "win32", { APPDATA: "C:/Users/a/AppData/Roaming" })).toBe(path.join("C:/Users/a/AppData/Roaming", "Claude"));
  });

  it("reads them into its own folder at once, and adds each folder only once", () => {
    const d = desktop();
    const root = path.join(tmp("rx-home-"), ".rerunix");
    prepareChatHome(root, [d.skills]);
    prepareChatHome(root, [d.skills]);
    expect(readConfig(root).sources).toEqual([expect.objectContaining({ label: CLAUDE_SKILLS_LABEL, path: d.skills })]);
    expect(readScan(root)?.skills.map((s) => s.name).sort()).toEqual(expect.arrayContaining(["docx", "morning"]));
  });

  it("a project is read as it is; the home folder and the disk's root are not projects", () => {
    const home = tmp("rx-h-");
    fs.mkdirSync(path.join(home, ".claude"));
    expect(isProject(home, home)).toBe(false);
    expect(isProject("/", home)).toBe(false);
    const proj = tmp("rx-p-");
    fs.mkdirSync(path.join(proj, ".git"));
    expect(isProject(proj, home)).toBe(true);
    expect(answerRoot(proj, {})).toEqual({ root: proj, chat: false });
    expect(answerRoot(home, { RERUNIX_ROOT: proj })).toEqual({ root: proj, chat: false });
  });
});

describe("the cards in chat", () => {
  it("say where real use is seen, with no Allow button that would do nothing here", async () => {
    const { startView, statusView } = await import("../src/mcp/card-views");
    const { REAL_USE_WHERE } = await import("../src/mcp/journeys");
    const st = { scanned: true, scannedAt: null, skills: 19, jobs: 20, sessionsAllowed: false, sample: false, next: ["x"] };
    const row = statusView(st, null, true).sections[0].rows[1];
    expect(row).toMatchObject({ title: "What Claude really did", sub: REAL_USE_WHERE });
    expect(row.allow).toBeUndefined();
    const start = startView(st, null, true);
    expect(start.sections[0].rows.some((r) => r.allow)).toBe(false);
    expect(start.sections[1].rows.find((r) => r.title.startsWith("See what Claude"))?.sub).toMatch(/^Only in Claude Code and Cowork/);
    expect(REAL_USE_WHERE).toMatch(/plain chat keeps none/i);
  });

  it("estimate_job in chat gives the steps to prove it here, with no command to run", async () => {
    const { toolAnswer } = await import("../src/mcp/answer");
    const d = desktop();
    const root = path.join(tmp("rx-home-"), ".rerunix");
    prepareChatHome(root, [d.skills]);
    const jobs = JSON.parse((toolAnswer("list_jobs", {}, "real", root) as { content: { text: string }[] }).content[0].text).data;
    const job = (jobs.jobs ?? jobs)[0];
    process.env.RERUNIX_CHAT = "1";
    try {
      const a = toolAnswer("estimate_job", { id: job.id }, "real", root) as { content: { text: string }[] };
      const data = JSON.parse(a.content[0].text).data;
      expect(data.commands).toBeUndefined();
      expect(data.afterYes).toMatch(/here in chat/);
      expect(a.content[0].text).not.toMatch(/npx/);
    } finally {
      delete process.env.RERUNIX_CHAT;
    }
  });

  it("get_real_use in chat says where it works, not 'not allowed'", async () => {
    const { toolAnswer } = await import("../src/mcp/answer");
    const d = desktop();
    const root = path.join(tmp("rx-home-"), ".rerunix");
    prepareChatHome(root, [d.skills]);
    process.env.RERUNIX_CHAT = "1";
    try {
      const a = toolAnswer("get_real_use", { id: "docx" }, "real", root) as { content: { text: string }[]; structuredContent?: unknown };
      expect(JSON.parse(a.content[0].text).data).toMatchObject({ state: "not-here" });
      expect(a.structuredContent).toBeUndefined();
    } finally {
      delete process.env.RERUNIX_CHAT;
    }
  });
});
