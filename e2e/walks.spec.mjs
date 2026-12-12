// The app's main walks, played in order on one app, as one person would use it. Each step checks words and controls a
// person sees, never CSS classes. scripts/e2e.mjs starts the app on the installed package with the network shut.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

test.describe.configure({ mode: process.env.E2E_KEEP_GOING ? "default" : "serial" });

const JOB = "Fix error messages";
const SKILL = "pdes-ux-writing";

test("open the app and scan the repo", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Step 1 · Load your skills")).toBeVisible();
  const scan = page.getByRole("button", { name: "Scan repo" });
  await page.getByRole("checkbox", { name: /I allow Rerunix to read the skills/ }).click();
  await scan.click();
  await expect(page.getByText("of 5 skills read")).toBeVisible();
  await expect(page.getByRole("heading", { name: "We found 7 jobs in your skills" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Skills Rerunix can't read")).toBeVisible();
  await expect(page.getByText("broken-skill", { exact: true })).toBeVisible();
});

test("the jobs list puts the shared job first, and a job says it can't rank yet", async ({ page }) => {
  await page.goto("/jobs");
  const first = page.getByRole("link", { name: new RegExp(JOB) }).first();
  await expect(first).toBeVisible();
  await first.click();
  await expect(page.getByRole("heading", { name: JOB, level: 1 })).toBeVisible();
  await expect(page.getByText("Not enough proof to choose yet")).toBeVisible();
  await expect(page.getByText(`Not ranked, ${SKILL}: No proof run yet.`)).toBeVisible();
  await expect(page.getByText("Not ranked, ux-copy: No proof run yet.")).toBeVisible();
});

test("proving a job shows what it would take, and nothing runs", async ({ page }) => {
  await page.goto("/jobs/fix-error-messages");
  await page.getByRole("link", { name: "Test this job" }).click();
  await expect(page.getByText("Pick a job. Claude runs it twice. You give the stars.")).toBeVisible();
  await expect(page.getByText("/mcp__rerunix__rate_job fix-error-messages").first()).toBeVisible();
  await expect(page.getByText("No model gives a score.", { exact: false })).toBeVisible();
  await expect(page.getByText("0 answers yet")).toBeVisible();
});

test("a skill lists its jobs and what testing them would cost", async ({ page }) => {
  await page.goto(`/skills/${SKILL}`);
  await expect(page.getByRole("heading", { name: SKILL, level: 1 })).toBeVisible();
  await expect(page.getByText("3 jobs read from its description")).toBeVisible();
  await expect(page.getByText(/18 runs · you approve before it starts/)).toBeVisible();
});

test("the anatomy says what holds each line, and a line opens", async ({ page }) => {
  await page.goto(`/skills/${SKILL}`);
  await page.getByRole("link", { name: "Anatomy", exact: true }).click();
  await expect(page.getByText("38 lines ask for something. 37 are held by words only.")).toBeVisible();
  await expect(page.getByText("What holds a line is a fact about the file. It is not a score.")).toBeVisible();
  await page.goto(`/skills/${SKILL}/anatomy/lines`);
  await page.locator(`a[href="/skills/${SKILL}/anatomy/lines/l27-2"]`).first().click();
  await expect(page.getByRole("heading", { name: /^Line 27/ })).toBeVisible();
  await expect(page.getByText(/A button names its action/).first()).toBeVisible();
});

test("Real use asks first, then reads the test sessions", async ({ page }) => {
  await page.goto(`/skills/${SKILL}`);
  await page.getByRole("link", { name: "Real use", exact: true }).click();
  await expect(page.getByText("Rerunix has not read your sessions yet")).toBeVisible();
  await expect(page.getByText(/sends nothing anywhere/)).toBeVisible();
  await page.getByRole("button", { name: "Allow reading" }).click();
  await expect(page.getByText("Read from 1 session in this repo where Claude loaded the skill.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("One session is too few to call a pattern.", { exact: false })).toBeVisible();
  await expect(page.getByText("Did not come up in 1 of 1").first()).toBeVisible();
});

test("a line flagged from a card in chat shows on its page", async ({ page }) => {
  // The card's "Flag this line" button calls the MCP server's flag_line tool. Here the walk calls it the same way.
  const sdk = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "node_modules", "@modelcontextprotocol", "sdk");
  const { Client } = await import(path.join(sdk, "dist/esm/client/index.js"));
  const { StdioClientTransport } = await import(path.join(sdk, "dist/esm/client/stdio.js"));
  const [cmd, ...rest] = JSON.parse(process.env.E2E_OFFLINE).flat();
  const fill = (a) => (a === "@CMD" ? process.env.E2E_BIN : a);
  const args = rest.flatMap((a) => (a === "@ARGS" ? ["mcp"] : [fill(a)]));
  const client = new Client({ name: "e2e", version: "0" });
  await client.connect(new StdioClientTransport({ command: fill(cmd), args, cwd: process.env.E2E_REPO, env: { ...process.env } }));
  const flagged = await client.callTool({ name: "flag_line", arguments: { skill: SKILL, line: "l27-2" } });
  await client.close();
  expect(flagged.isError).toBeFalsy();

  await page.goto(`/skills/${SKILL}/anatomy/lines/l27-2`);
  await expect(page.getByText("Line 27: Did not come up in 1 of 1 session.")).toBeVisible();
  await expect(page.getByText(/You flagged this line on .*, from a Rerunix card in Claude\./)).toBeVisible();
});
