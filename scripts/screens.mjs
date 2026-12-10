/**
 * Opens every screen in the built app, in each data mode, and takes a screenshot.
 * Fails when a page answers 500 or more, or logs an error in the browser console.
 * Run after `npm run build`. Screenshots go to test-results/screens/.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-results", "screens");
fs.mkdirSync(out, { recursive: true });

const EMPTY = ["/test", "/jobs", "/skills", "/sources", "/mcp", "/tests", "/impact"];
const REAL = ["/scan", "/test", "/jobs", "/jobs/fix-error-messages", "/skills", "/skills/pdes-ux-writing", "/skills/pdes-ux-writing/anatomy", "/skills/pdes-ux-writing/anatomy/lines", "/skills/pdes-ux-writing/source", "/skills/pdes-ux-writing/use", "/sources"];
const SAMPLE = [
  "/test", "/jobs", "/jobs/fix-error-messages", "/jobs/fix-error-messages/run",
  "/jobs/fix-error-messages/score", "/jobs/fix-error-messages/test-added",
  "/skills", "/skills/pdes-ux-writing", "/skills/pdes-ux-writing/benchmark", "/skills/pdes-ux-writing/promises",
  "/skills/pdes-ux-writing/use", "/skills/pdes-ux-writing/anatomy", "/skills/pdes-ux-writing/anatomy/lines",
  "/skills/pdes-ux-writing/anatomy/lines/o21", "/skills/pdes-ux-writing/anatomy/lines/l56", "/skills/pdes-ux-writing/anatomy/held", "/tests", "/tests/pdes-ux-writing", "/impact", "/sources", "/mcp",
];

async function serve(cwd, port) {
  const ui = spawn(process.execPath, [path.join(root, "bin/rerunix.js"), "--no-open", "--port", String(port)], {
    cwd, stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, RERUNIX_DATA: "", RERUNIX_CLAUDE_HOME: "off", RERUNIX_DEV_SAMPLE: "1" },
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("the app did not start in 60s")), 60000);
    ui.stdout.on("data", (d) => String(d).includes("is running at") && (clearTimeout(t), resolve()));
  });
  return ui;
}

const failures = [];
// CHROMIUM_PATH lets a machine with its own browser skip `npx playwright install`.
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

async function shoot(label, port, routes, cookie) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (cookie) await ctx.addCookies([{ name: "rerunix-mode", value: cookie, url: `http://localhost:${port}` }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  for (const r of routes) {
    errors.length = 0;
    const res = await page.goto(`http://localhost:${port}${r}`, { waitUntil: "networkidle" });
    const status = res?.status() ?? 0;
    const file = `${label}${r.replaceAll("/", "_")}.png`;
    // The walk: pills are for buttons, fields, chips and tabs only. A box taller than
    // a control (a list, panel, well, text area) with a pill corner looks wrong.
    const pills = await page.evaluate(() =>
      [...document.querySelectorAll("body *")]
        .filter((el) => {
          const cs = getComputedStyle(el);
          const r = parseFloat(cs.borderTopLeftRadius);
          const h = el.getBoundingClientRect().height;
          return r >= 100 && h > 56 && cs.display !== "none" && !["IMG", "svg"].includes(el.tagName);
        })
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} (${Math.round(el.getBoundingClientRect().height)})`),
    );
    if (pills.length) failures.push(`${label} ${r}: pill corner on a box: ${pills.join(", ")}`);
    // Squeezed text: a heading or sentence wrapped to about one word a line.
    const squeezed = await page.evaluate(() =>
      [...document.querySelectorAll("main h1, main h2, main h3, main p, [data-empty-state] div")]
        .filter((el) => {
          const text = (el.textContent ?? "").trim();
          const w = el.getBoundingClientRect().width;
          if (text.split(/\s+/).length < 4 || w <= 0 || el.children.length) return false;
          const cs = getComputedStyle(el);
          const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
          const lines = Math.round(el.getBoundingClientRect().height / lh);
          // Wraps to 3 or more lines with under 2.5 words a line: one word a line, the squeeze.
          return lines >= 3 && text.split(/\s+/).length / lines < 2.5;
        })
        .map((el) => `"${el.textContent.trim().slice(0, 40)}" (${Math.round(el.getBoundingClientRect().width)} wide)`),
    );
    if (squeezed.length) failures.push(`${label} ${r}: squeezed text: ${squeezed.join(", ")}`);
    await page.screenshot({ path: path.join(out, file), fullPage: true });
    if (status >= 500 || errors.length) failures.push(`${label} ${r}: ${status} ${errors.join(" | ")}`);
    console.log(`${status >= 500 || errors.length ? "✗" : "✓"} ${label} ${r} (${status})`);
  }
  await ctx.close();
}

// The rule: 16px from the card's top row to its title. The row is the status badge (the pill itself)
// and the source line; whichever ends lower sets the 16px. The row's own box must end there too.
async function checkBadgeGap(port, cookie) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (cookie) await ctx.addCookies([{ name: "rerunix-mode", value: cookie, url: `http://localhost:${port}` }]);
  const page = await ctx.newPage();
  // The Jobs page is a list now; job cards with a badge now live on the scan result only.
  for (const r of cookie ? ["/skills"] : ["/scan", "/skills"]) {
    await page.goto(`http://localhost:${port}${r}`, { waitUntil: "networkidle" });
    const gaps = await page.evaluate(() =>
      [...document.querySelectorAll("article")].flatMap((a) => {
        const pill = a.querySelector(".rx-corner-float > *");
        const title = a.querySelector("h3");
        const caption = a.querySelector(".rx-corner-float + p");
        const row = a.querySelector(".rx-card-top");
        if (!pill || !title || !row) return [];
        const low = Math.max(pill.getBoundingClientRect().bottom, caption?.textContent ? caption.getBoundingClientRect().bottom : 0);
        const t = title.getBoundingClientRect().top;
        return [Math.round(t - low), Math.round(t - row.getBoundingClientRect().bottom)];
      }),
    );
    const bad = gaps.filter((g) => g !== 16);
    if (!gaps.length || bad.length) failures.push(`badge gap ${cookie ?? "real"} ${r}: ${JSON.stringify(gaps)}`);
    console.log(`${bad.length || !gaps.length ? "✗" : "✓"} badge to title is 16px on ${gaps.length / 2} cards, from the row and its lowest part (${cookie ?? "real"} ${r})`);
  }
  await ctx.close();
}

const empty = fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-empty-"));
const real = fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-real-"));
fs.cpSync(path.join(root, "test/fixtures/repo"), real, { recursive: true, filter: (s) => !s.includes(".rerunix") });

const base = 6300 + Math.floor(Math.random() * 50);
let ui = await serve(empty, base);
try {
  await shoot("empty", base, EMPTY);
  await shoot("sample", base, SAMPLE, "sample");
  await checkBadgeGap(base, "sample");
} finally {
  ui.kill("SIGTERM");
}
const scan = spawn(process.execPath, [path.join(root, "bin/rerunix.js"), "scan"], { cwd: real, stdio: "ignore" });
await new Promise((r) => scan.on("exit", r));
ui = await serve(real, base + 60);
try {
  await shoot("real", base + 60, REAL);
  await checkBadgeGap(base + 60);
} finally {
  ui.kill("SIGTERM");
}
await browser.close();

if (failures.length) {
  console.error(`\n${failures.length} screens failed:\n${failures.join("\n")}`);
  process.exit(1);
}
console.log(`\nAll screens open cleanly. Screenshots in ${path.relative(root, out)}/`);
