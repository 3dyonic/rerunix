/**
 * The rerunix command. No network calls and no telemetry: the app is served on
 * localhost from the prebuilt files in this package, and the scan only reads files.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import readline from "node:readline/promises";
import { DataMode } from "../src/api/schema";
import { answerSessionLogs, sessionLogsAllowed } from "../src/core/config";
import { forgetEvidence } from "../src/core/evidence";
import { loadedOverview, observeSkill, type LineState } from "../src/core/observe";
import { skillFindingsOfFile, skillFindingsText } from "../src/core/skill-findings";
import { doctorFor, doctorText } from "../src/core/skill-doctor";
import { judgeContext, judgeRun, verdictText } from "../src/core/judge";
import { readRuns, saveRuns, sideBySide, sideBySideText, summarize, summaryText } from "../src/core/runs";
import { hookProof, hookStatus, HOOKS, installHooks, proofText, runHook, statusText, uninstallHooks } from "../src/core/hooks";
import { casesFor, evalCommand, evalsDir, exportVersionNote, filesUnder, gradersFor, importResult, newerVersion, runCount, toolsFor, writeSuite } from "../src/core/evals";
import { countOf, loadedSkills, readSessionFile, readSessions, sessionsDir, measuredLoads, toolNamesSeen } from "../src/core/sessions";
import { defaultMode } from "../src/core/data";
import { anatomyCensus, anatomyOfFile, anatomySummary, writeAnatomy } from "../src/core/anatomy";
import { coverageLine, loadTestPack, makeTests, testsSummary, writeTests } from "../src/core/line-tests";
import { absolute, pretty, repoRoot } from "../src/core/paths";
import { checkSkill, sharedClaims } from "../src/core/skill-check";
import { ownChecksLine } from "../src/core/own-checks";
import type { ScriptPowers } from "../src/core/script-powers";
import type { Part } from "../src/core/parts";
import type { SkillInputs } from "../src/core/inputs";
import type { Rule } from "../src/core/rules";
import type { TemplateShape } from "../src/core/template";
import type { DoneCriterion } from "../src/core/done-check";
import type { BundledFile } from "../src/core/bundle";
import { programOf, type ToolFit } from "../src/core/tool-fit";
import type { DescriptionTest } from "../src/core/description-tests";
import { gradeLoadRuns, loadCommand, loadGradeText, planLoadRuns, readLoadRuns } from "../src/core/load-tests";
import { afterLoadOfFile, afterLoadText } from "../src/core/after-load";
import { LISTING_CAP, type FrontMatterField } from "../src/core/front-matter";
import { scan, writeScan } from "../src/core/scan";
import { mcpConfig } from "../src/mcp/tools";
import { historyFor, historyText } from "../src/core/history";
import { clearAppLink, writeAppLink } from "../src/core/app-link";

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VERSION: string = JSON.parse(fs.readFileSync(path.join(pkgRoot, "package.json"), "utf8")).version;

const HELP = `rerunix ${VERSION}: does your skill really do the job?

Usage
  npx rerunix                 Open the app for the repo you are in
  npx rerunix scan            Read the SKILL.md files here and list their jobs
  npx rerunix check [skill]   Fail on broken YAML, wrong name, or a missing file; report shape gaps
  npx rerunix anatomy <skill> Take one SKILL.md apart: every instruction line, its kind, what holds it
  npx rerunix anatomy --census
                              Count how many lines Rerunix could sort, over every skill here
  npx rerunix observe [skill] Show, line by line, what Claude did after it loaded a skill here
  npx rerunix sessions        List this repo's Claude Code sessions: skills loaded, commands, edits
  npx rerunix load-tests <skill[,skill:d2]>
                              Print one command per trigger phrase or job, for you to run
  npx rerunix load-tests --grade
                              Read the runs from your session logs: did Claude load the skill?
  npx rerunix doctor          Put Claude Code's /skill-doctor report next to what Rerunix reads in your sessions
  npx rerunix judge <skill> --log <session file>
                              Score one finished run with the skill's proven tests, and keep the verdict
  npx rerunix judge <skill>   Show the kept verdicts by source: staged with, staged without, live
  npx rerunix history <skill> Whether the skill, Claude Code or the model changed since it was last proven, its
                              recent runs, and what git says about the files Claude wrote with it
  npx rerunix hooks install   Judge real work as it happens: check skills at session start and after a SKILL.md
                              edit, and judge each skill Claude used when it ends a turn. Informs, never blocks
  npx rerunix hooks status    Show which of Rerunix's hooks are on in this repo, and from the session logs how
                              often each ran here and how long Claude Code waited for it
  npx rerunix hooks uninstall Take Rerunix's hooks out, and nothing else
  npx rerunix evals export <skill> [--prompt "<task>"]
                              Write a plugin eval suite from the skill's proven tests, to run with and without
                              the skill. Prints the command; Rerunix never runs it
  npx rerunix evals import <skill>
                              Judge each run plugin eval made, from its own log, next to the rest
  npx rerunix mcp             Start the local MCP server (stdio) for Claude Code

Options for the app
  --port <n>                  Port on localhost (default 6060)
  --no-open                   Don't open the browser
  --data <empty|real>         Which data to show (default: empty until a scan, then real)

Options for scan
  --json                      Print the result as JSON

Options for anatomy
  --lines                     List every line with its tags
  --tests                     List the tests made from the skill's own words, each with its proof
  --json                      Print the result as JSON

Options for observe
  --yes                       Allow reading this repo's session logs without being asked
  --skill-only                Show what the SKILL.md itself shows. Reads no sessions
  --forget                    Delete the proof lines Rerunix kept
  --json                      Print the result as JSON

Options for doctor
  --yes                       Allow reading this repo's session logs without being asked
  --all-folders               Read the session logs of every folder, as skill doctor does
  --json                      Print the result as JSON

Options for judge
  --log <file>                The session log of the run to score
  --without                   The run was meant to be without the skill (default: with it)
  --live                      The run is a turn of real work, not a staged run
  --case <name>               The staged case the run belongs to, to compare its runs for consistency
  --json                      Print the result as JSON

Options for hooks
  --yes                       With status: allow reading this repo's session logs without being asked
  --json                      With status: print the result as JSON
  --strict                    Also send Claude back when it says it ran something, or that it is done, and the log
                              doesn't back it. Once per turn; it never loops

Options for evals export
  --prompt "<task>"           A task for the skill, in your words. Give it more than once for more cases.
                              The skill's own trigger phrases and jobs are added when its tests prove them
  --avoid "<task>"            A task the skill should stay out of, in your words. Give it more than once for more cases
  --files <path>              A file or folder of this repo each run starts with, such as the notes or scripts the
                              skill's steps use. Give it more than once. Each run otherwise starts in an empty folder
  --runs <n>                  Runs per case and side (default 3)

Options for evals import
  --result <file>             Plugin eval's result file (default: the one the export's command writes)

Options for sessions
  --yes                       Allow reading this repo's session logs without being asked
  --forget                    Take that permission back
  --json                      Print the counts as JSON

Options for load-tests
  --grade                     Grade the runs you made. Needs the OK to read session logs
  --yes                       Allow reading this repo's session logs without being asked
  --json                      Print the result as JSON

Options for mcp
  --print-config              Print the snippet that adds it to Claude Code, then exit

Rerunix reads your repo and writes only .rerunix/ in it. It sends nothing anywhere.
With your OK, asked once, it also reads this repo's Claude Code session logs.
`;

interface Args {
  cmd: string;
  flags: Record<string, string | boolean>;
}

export function parseArgs(argv: string[]): Args {
  const flags: Record<string, string | boolean> = {};
  let cmd = "ui";
  let sawCmd = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h") flags.help = true;
    else if (a === "-v") flags.version = true;
    else if (a.startsWith("--")) {
      const [k, inline] = a.slice(2).split("=", 2);
      if ((k === "prompt" || k === "avoid" || k === "files") && (inline !== undefined || argv[i + 1] !== undefined)) {
        // --prompt, --avoid and --files can be given more than once: the values are kept apart by a unit separator.
        const p = inline ?? argv[++i];
        flags[k] = typeof flags[k] === "string" ? `${flags[k]}\u001f${p}` : p;
      } else if (inline !== undefined) flags[k] = inline;
      else if ((k === "port" || k === "data" || k === "log" || k === "runs" || k === "case" || k === "result") && argv[i + 1] && !argv[i + 1].startsWith("-")) flags[k] = argv[++i];
      else flags[k] = true;
    } else if (!sawCmd) {
      cmd = a;
      sawCmd = true;
    } else if ((cmd === "anatomy" || cmd === "observe" || cmd === "check" || cmd === "load-tests" || cmd === "judge" || cmd === "history" || cmd === "hooks" || cmd === "hook" || cmd === "evals") && flags._arg === undefined) flags._arg = a;
    else flags._extra = a;
  }
  return { cmd, flags };
}

function fail(message: string): never {
  process.stderr.write(`rerunix: ${message}\n\n${HELP}`);
  process.exit(1);
}

function dataMode(flags: Args["flags"]): DataMode {
  if (flags.data === undefined) return defaultMode();
  const parsed = DataMode.safeParse(flags.data);
  if (!parsed.success || (parsed.data === "sample" && process.env.RERUNIX_DEV_SAMPLE !== "1")) fail(`--data must be empty or real, not "${String(flags.data)}".`);
  return parsed.data;
}

function openBrowser(url: string) {
  const [cmd, args] =
    process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  try {
    spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  } catch {
    /* No browser here: the URL is printed anyway. */
  }
}

function listen(server: http.Server, port: number, tries = 10): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", (e: NodeJS.ErrnoException) => {
      if (e.code === "EADDRINUSE" && tries > 1) resolve(listen(server, port + 1, tries - 1));
      else reject(e);
    });
    server.listen(port, "127.0.0.1", () => resolve(port));
  });
}

/**
 * The built app. In the package it is standalone/: Next.js's own standalone build, with the trimmed runtime it needs,
 * so nothing has to be installed. In the repo before that is built, it is .next/ with Next.js from node_modules.
 */
async function builtApp() {
  const standalone = path.join(pkgRoot, "standalone");
  const settings = path.join(standalone, ".next", "required-server-files.json");
  if (fs.existsSync(settings)) {
    const { config } = JSON.parse(fs.readFileSync(settings, "utf8"));
    // What Next.js's own standalone server sets: the config fixed at build time, so no next.config file is read.
    process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(config);
    const next = createRequire(path.join(standalone, "server.js"))("next") as typeof import("next").default;
    return next({ dev: false, dir: standalone, quiet: true, conf: config });
  }
  if (!fs.existsSync(path.join(pkgRoot, ".next", "BUILD_ID"))) return null;
  const { default: next } = await import("next");
  return next({ dev: false, dir: pkgRoot, quiet: true });
}

async function ui(flags: Args["flags"]) {
  const mode = dataMode(flags);
  if (flags.data !== undefined) process.env.RERUNIX_DATA = mode;
  const port = flags.port === undefined ? 6060 : Number(flags.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail(`--port must be a number from 1 to 65535.`);
  const app = await builtApp();
  if (!app) fail("this copy of rerunix has no built app. Run `npm run build` in the package first.");
  process.stdout.write(`Rerunix ${VERSION} · reading ${pretty(repoRoot())}\nStarting the app…\n`);
  // The app's own start-up lines (config timing and the like) are not ours to show: keep the output to Rerunix.
  const write = process.stdout.write.bind(process.stdout);
  const log = console.log;
  process.stdout.write = (() => true) as typeof process.stdout.write;
  console.log = () => {};
  try {
    await app.prepare();
  } finally {
    process.stdout.write = write;
    console.log = log;
  }
  const handle = app.getRequestHandler();
  const server = http.createServer((req, res) => void handle(req, res));
  const used = await listen(server, port);
  const url = `http://localhost:${used}`;
  process.stdout.write(
    `\nRerunix is running at ${url}${used !== port ? ` (port ${port} was busy)` : ""}\n` +
      `Showing: ${mode === "sample" ? "sample data" : mode === "real" ? "your last scan" : "nothing yet. Scan from the app or run `npx rerunix scan`"}\n` +
      `Press Ctrl+C to stop.\n`,
  );
  if (!flags["no-open"] && !process.env.CI) openBrowser(url);
  // A chat card opens pages in this app, so it needs to know where the app runs.
  writeAppLink(url);
  const stop = () => {
    clearAppLink();
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

function checkCmd(flags: Args["flags"]) {
  const result = scan();
  const want = typeof flags._arg === "string" ? flags._arg : "";
  const skills = want
    ? result.skills.filter((s) => s.id === want || s.name === want)
    : result.skills.filter((s) => s.state !== "cant-read");
  if (want && !skills.length) fail(`no skill named "${want}" here.`);
  let failed = 0;
  // Session logs are read only when the person allowed it for this repo, and only this repo's.
  const mayRead = sessionLogsAllowed() === true;
  const logFiles = mayRead ? readSessions({ root: repoRoot(), all: true }).flatMap((s) => [s.file, ...s.subagentFiles]) : [];
  const seenTools = mayRead ? toolNamesSeen(logFiles) : undefined;
  const measured = measuredLoads(logFiles);
  const unread = "Rerunix may not read this repo's session logs (allow with: npx rerunix sessions --yes)";
  const skillNames = new Set(result.skills.map((s) => s.name));
  const shared = sharedClaims(result.skills, result.jobs);
  for (const skill of skills) {
    const r = checkSkill(skill.id, absolute(skill.path), { seenTools, skillNames });
    const head = [`${skill.id} (${pretty(skill.path)})`];
    if (r.fails.length) {
      failed += 1;
      head.push(...r.fails.map((f) => `  FAIL ${f.message}`));
    }
    const how: Record<string, string> = {
      manifest: "listed in SKILLS-SOURCES.md",
      plugin: "the plugin it ships in",
      submodule: "the git repository it was cloned from",
      "front-matter": "named in its front matter",
      folder: "the folder it sits in",
      author: "its author",
      parent: "the skill folder it sits in",
      prefix: "a guess: other skills share the start of its name",
    };
    // Front matter that does not parse may hold the source and maker: unknown, not missing.
    const fmUnread = r.report.frontMatterUnread;
    const unreadNote = "not checked, the front matter was not read";
    head.push(skill.origin && skill.origin.how !== "none" ? `  Source: ${skill.origin.label} (${how[skill.origin.how] ?? skill.origin.how})` : fmUnread ? `  Source: ${unreadNote}` : "  Source: not found in its files");
    head.push(
      skill.maker === "Unknown"
        ? fmUnread ? `  Maker: ${unreadNote}` : "  Maker: not named in its files"
        : skill.origin && skill.maker === skill.origin.label && skill.origin.how !== "author"
          ? `  Maker: not named in its files; shown as its source, ${skill.maker}`
          : `  Maker: ${skill.maker}`,
    );
    if (fmUnread) head.push("  Not checked: the front matter does not parse, so its name, description, triggers and tools were not read");
    else {
      if (r.report.descriptionWords !== undefined) head.push(`  Description: ${r.report.descriptionWords} words`);
      head.push(r.report.useWhen ? `  Use when: ${r.report.useWhen}` : "  Use when: the description does not say when to use it");
      const tr = r.report.triggers ?? [];
      head.push(tr.length
        ? `  Triggers: ${tr.length} quoted ${tr.length === 1 ? "phrase" : "phrases"} in the description: ${tr.slice(0, 5).map((q) => `"${q}"`).join(", ")}${tr.length > 5 ? ", …" : ""}`
        : "  Triggers: the description quotes no phrase a person would say");
    }
    for (const c of shared.get(skill.id) ?? []) {
      const what = [
        c.jobs.length ? `${c.jobs.length === 1 ? "the job" : "the jobs"} ${c.jobs.map((j) => `"${j}"`).join(", ")}` : "",
        c.triggers.length ? `${c.triggers.length === 1 ? "the phrase" : `${c.triggers.length} phrases:`} ${c.triggers.slice(0, 3).map((q) => `"${q}"`).join(", ")}${c.triggers.length > 3 ? ", …" : ""}` : "",
      ].filter(Boolean).join(" and ");
      head.push(`  Same claim as ${c.skill}: ${what}`);
    }
    if (!fmUnread) head.push(...descriptionTestLines(r.report.descriptionTests ?? []));
    head.push(r.report.saysWhy ? "  Why: a section says why it exists" : "  Why: no section says why it exists");
    if (r.report.saysWhen === "section") head.push("  When: a section says when to use it");
    if (!fmUnread) head.push(...frontMatterLines(r.report.frontMatter ?? [], r.report.listing));
    // A description in front matter that was not read is not missing: it is unknown.
    head.push(...partLines((r.report.parts ?? []).filter((p) => !(fmUnread && p.name === "description"))));
    if (r.report.inputs) head.push(...inputLines(r.report.inputs));
    head.push(...templateLines(r.report.templates ?? []));
    head.push(...doneLines(r.report.done ?? []));
    head.push(...bundleLines(r.report.bundle ?? []));
    if (r.report.toolFit) head.push(...toolFitLines(r.report.toolFit));
    head.push(...ruleLines(r.report.rules ?? []));
    const ex = r.report.examples ?? [];
    const exPart = (r.report.parts ?? []).find((p) => p.name === "examples" && p.found);
    if (ex.length || exPart) {
      const bad = ex.filter((e) => e.kind === "bad").length;
      const at = [...new Set(ex.map((e) => e.n))];
      const parts = [
        exPart ? `a section of examples (${exPart.spans.map((s) => `lines ${s.start}-${s.end}`).join("; ")})` : "",
        ex.length ? `${ex.length} example ${ex.length === 1 ? "line" : "lines"} among the instructions${bad ? `, ${bad} of them what not to write` : ""} (line${at.length === 1 ? "" : "s"} ${at.slice(0, 6).join(", ")}${at.length > 6 ? ", …" : ""})` : "",
      ].filter(Boolean);
      head.push(`  Examples: ${parts.join("; ")}. Kept apart: they show, they do not instruct`);
    }
    for (const f of r.report.toolFindings ?? []) {
      const what =
        f.status === "built-in" ? "a Claude Code tool"
        : f.status === "seen" ? "used in this repo's sessions"
        : f.status === "short-name" ? (f.fullName ? `written without its server; this repo's sessions call it ${f.fullName}` : `written without its server; ${f.sameEnd} tools in this repo's sessions end with this name`)
        : f.status === "not-checked" ? `not a Claude Code tool. Not checked against your sessions: ${unread}`
        : "not a Claude Code tool and not seen in this repo's sessions";
      head.push(`  Tool ${f.name} (${f.where}${f.line ? `, line ${f.line}` : ""}): ${what}`);
    }
    for (const m of r.report.mentions ?? []) {
      if (!m.here) head.push(`  Line ${m.line}: mentions the skill ${m.name}, which is not installed here`);
    }
    const here = (r.report.mentions ?? []).filter((m) => m.here);
    if (here.length) head.push(`  Mentions ${here.length} other ${here.length === 1 ? "skill" : "skills"} (${here.filter((m) => m.linked).length} linked): ${here.map((m) => m.name).join(", ")}`);
    for (const u of r.report.unfoundFiles ?? []) head.push(`  Line ${u.line}: names ${u.path}, which is not in the skill's folder (it may live in your project)`);
    const cost = r.report.loadCost;
    const real = cost && measured.get(`${path.dirname(absolute(skill.path))}\n${cost.chars}`);
    if (real) head.push(`  Load cost: at most ${real.tokens.toLocaleString("en-US")} tokens, measured over ${real.loads} ${real.loads === 1 ? "load" : "loads"} in this repo's sessions`);
    else if (cost) head.push(`  Load cost: about ${cost.tokens.toLocaleString("en-US")} tokens, estimated from ${cost.chars.toLocaleString("en-US")} characters; ${!mayRead ? `not measured: ${unread}` : logFiles.length ? "not measured: no load in this repo's sessions shows what it cost" : "not measured: this repo has no session logs yet"}`);
    const size = r.report.size;
    if (size) head.push(size.firstLostLine
      ? `  Size: the body has ${size.bodyChars.toLocaleString("en-US")} characters. After a compaction Claude Code keeps the first ${size.keptChars.toLocaleString("en-US")}, so from line ${size.firstLostLine} on can be lost`
      : `  Size: the body has ${size.bodyChars.toLocaleString("en-US")} characters and fits in what Claude Code keeps after a compaction`);
    const long = r.report.longSteps ?? [];
    if (long.length) head.push(`  Long steps: ${long.length} numbered ${long.length === 1 ? "step has" : "steps have"} more than 20 words (longest ${Math.max(...long.map((s) => s.words))} words, line ${long.reduce((a, s) => (s.words > a.words ? s : a)).line})`);
    if (r.report.promises) head.push(`  ${coverageLine(r.report.promises)}`);
    const own = ownChecksLine(r.report.innerChecks);
    if (own) head.push(`  ${own}`);
    head.push(...scriptLines(r.report.scripts ?? []));
    if (!r.fails.length && flags.json) {
      /* json mode below */
    }
    if (!flags.json) process.stdout.write(head.join("\n") + "\n\n");
  }
  if (flags.json) process.stdout.write(JSON.stringify(skills.map((s) => checkSkill(s.id, absolute(s.path), { seenTools, skillNames })), null, 2) + "\n");
  if (failed) process.exit(1);
}

/** The front matter as lines for the check output: what Claude Code acts on, accepts, and never reads. */
function frontMatterLines(fields: FrontMatterField[], listing?: { chars: number; cut: number }): string[] {
  if (!fields.length) return [];
  const of = (s: FrontMatterField["status"]) => fields.filter((f) => f.status === s).map((f) => f.key);
  const acted = of("acted-on");
  const accepted = of("accepted");
  const ignored = fields.filter((f) => f.status === "ignored");
  const out = [`  Front matter: ${fields.length} ${fields.length === 1 ? "field" : "fields"}. Claude Code acts on ${acted.join(", ") || "none"}`];
  if (accepted.length) out.push(`    accepted but not acted on: ${accepted.join(", ")}`);
  if (ignored.length) out.push(`    never read by Claude Code: ${ignored.map((f) => (f.meant ? `${f.key} (Claude Code reads ${f.meant})` : f.key)).join(", ")}`);
  for (const f of fields) if (f.problem) out.push(`    ${f.key} ${f.problem}`);
  if (listing?.cut) out.push(`    description and when_to_use run to ${listing.chars} characters; Claude sees the first ${LISTING_CAP}, so the last ${listing.cut} never reach it`);
  return out;
}

/** The output templates as lines for the check output: where each is and the shape it asks for. */
function templateLines(ts: TemplateShape[]): string[] {
  if (!ts.length) return ["  Output template: none, so the result has no fixed shape to check"];
  const list = (xs: string[], n = 4) => xs.slice(0, n).join(", ") + (xs.length > n ? `, and ${xs.length - n} more` : "");
  const out = [`  Output template${ts.length === 1 ? "" : "s"}: ${ts.length}`];
  for (const t of ts.slice(0, 4)) {
    const where = t.lines ? `${t.source} lines ${t.lines.start}-${t.lines.end}` : t.source;
    const shape = [
      t.headings.length ? `headings ${list(t.headings)}` : "",
      t.tables.length ? `${t.tables.length === 1 ? "a table" : `${t.tables.length} tables`} with columns ${list(t.tables[0].columns)}` : "",
      t.fields.length ? `fields ${list(t.fields)}` : "",
      t.placeholders.length ? `${t.placeholders.length} ${t.placeholders.length === 1 ? "blank" : "blanks"} to fill` : "",
    ].filter(Boolean);
    out.push(`    ${where} (${t.format}): ${shape.length ? shape.join("; ") : "no headings, tables, fields or blanks read"}`);
  }
  if (ts.length > 4) out.push(`    and ${ts.length - 4} more (all of them with --json)`);
  return out;
}

/** Whether the allowed-tools list fits what the skill runs, as lines for the check output. */
/** The tests written from the description: one per trigger phrase or job, with the ones dropped and why. */
function descriptionTestLines(tests: DescriptionTest[]): string[] {
  if (!tests.length) return ["  Tests from the description: none, it quotes no trigger phrase and names no job"];
  const kept = tests.filter((t) => t.proof.state === "proven");
  const stays = tests.some((t) => t.kind === "skill-stays-out");
  const out = [`  Tests from the description: ${tests.length}, ${kept.length} proven. Each asks: when a person sends these words, does Claude load the skill${stays ? ", or leave it alone where the description rules them out" : ""}? They run only when you start them.`];
  for (const t of tests) {
    const from = t.from.length === 2 ? "trigger and job" : t.from[0] === "not-for" ? `not for${t.instead ? `, use ${t.instead}` : ""}` : t.from[0];
    out.push(`    ${from.padEnd(15)} "${t.prompt}"${t.proof.state === "dropped" ? `  dropped: ${t.proof.reason}` : ""}`);
  }
  return out;
}

function toolFitLines(f: ToolFit): string[] {
  const programs = (cmds: string[] = []) => [...new Set(cmds.map(programOf))].join(", ");
  const bash = f.uses.find((u) => u.tool === "Bash");
  if (!f.listed.length)
    return bash ? [`  Allowed tools: none listed, so Claude Code asks before each command the skill runs (${programs(bash.commands)}) unless your own settings allow it`] : [];
  const out = [`  Allowed tools: ${f.listed.length} listed. Commands and MCP tools are checked against what the skill uses`];
  for (const m of f.missing) {
    const what = m.tool === "Bash" ? (m.commands ?? []).slice(0, 3).map((c) => (c === "script" ? "a bundled script" : `\`${c.length > 60 ? c.slice(0, 59) + "…" : c}\``)).join(", ") : m.tool;
    out.push(`    Used but not allowed, so Claude Code asks each time unless your own settings allow it: ${what} (line${m.lines.length === 1 ? "" : "s"} ${m.lines.slice(0, 5).join(", ")})`);
  }
  if (f.wideBash) out.push(`    Wider than needed: plain Bash lets any shell command run without asking, and the skill runs only ${f.wideBash.join(", ")}`);
  const unused = [...f.unused, ...f.unusedPatterns];
  if (unused.length) out.push(`    Allowed, but no step in the skill's text uses it: ${unused.slice(0, 5).join(", ")}${unused.length > 5 ? `, and ${unused.length - 5} more` : ""}`);
  if (f.notChecked.length) out.push(`    Not checked: ${f.notChecked.join(", ")}. Only commands and MCP tools are read from the skill's words`);
  return out;
}

/** The bundled files as lines for the check output: counts by kind, how each is reached, and the ones nothing points to. */
function bundleLines(b: BundledFile[]): string[] {
  if (!b.length) return [];
  const kinds = (["script", "reference", "template", "asset", "other"] as const)
    .map((k) => [k, b.filter((x) => x.kind === k).length] as const)
    .filter(([, n]) => n)
    .map(([k, n]) => `${n} ${k === "other" ? "other" : k}${n === 1 ? "" : "s"}`);
  const named = b.filter((x) => x.lines.length).length;
  const folder = b.filter((x) => !x.lines.length && x.byFolder).length;
  const via = b.filter((x) => !x.lines.length && !x.byFolder && x.via).length;
  const none = b.filter((x) => !x.reached);
  const out = [`  Bundled files: ${b.length} (${kinds.join(", ")}). SKILL.md names ${named}, names the folder of ${folder}, and ${via} are named by another bundled file`];
  for (const x of b.filter((x) => x.lines.length).slice(0, 4)) out.push(`    ${x.path}: line${x.lines.length === 1 ? "" : "s"} ${x.lines.slice(0, 5).join(", ")}${x.lines.length > 5 ? ", …" : ""}`);
  if (none.length) out.push(`  Nothing points to ${none.length} bundled ${none.length === 1 ? "file" : "files"}, so Claude has no reason to open ${none.length === 1 ? "it" : "them"}: ${none.slice(0, 4).map((x) => x.path).join(", ")}${none.length > 4 ? `, and ${none.length - 4} more` : ""}`);
  return out;
}

/** The done check as lines for the check output: each criterion and what a fixed rule could check in it. */
function doneLines(d: DoneCriterion[]): string[] {
  if (!d.length) return ["  Done check: nothing says what must be true before it is done"];
  const judged = d.filter((x) => !x.checkable.length).length;
  const out = [`  Done check: ${d.length} ${d.length === 1 ? "criterion" : "criteria"}; ${d.length - judged} ${d.length - judged === 1 ? "names" : "name"} something a fixed rule could check, ${judged} ${judged === 1 ? "is" : "are"} judgment only`];
  for (const x of d.slice(0, 6)) out.push(`    line ${x.line}${x.checkable.length ? ` (names a ${x.checkable.join(", a ")})` : " (judgment only)"}: ${x.text.length > 100 ? x.text.slice(0, 99) + "…" : x.text}`);
  if (d.length > 6) out.push(`    and ${d.length - 6} more (all of them with --json)`);
  return out;
}

/** The skill's rules as lines for the check output: counts, then the first few with their lines. */
function ruleLines(rules: Rule[]): string[] {
  if (!rules.length) return ["  Rules: no line says never, always or must"];
  const n = (s: Rule["strength"]) => rules.filter((r) => r.strength === s).length;
  const outside = rules.filter((r) => !r.inRules).length;
  const held = rules.filter((r) => r.heldBy !== "words").length;
  const kinds = [n("forbids") ? `${n("forbids")} forbid` : "", n("requires") ? `${n("requires")} require` : "", n("advises") ? `${n("advises")} advise` : ""].filter(Boolean).join(", ");
  const out = [
    `  Rules: ${rules.length} (${kinds}); ${outside} sit outside a rules section; ${held ? `${held} held by a script, tool or template, the rest by words only` : "all held by words only"}`,
  ];
  for (const r of rules.slice(0, 8)) out.push(`    line ${r.line} (${r.word}): ${r.text.length > 110 ? r.text.slice(0, 109) + "…" : r.text}`);
  if (rules.length > 8) out.push(`    and ${rules.length - 8} more (all of them with --json)`);
  return out;
}

/** What the skill needs before it can start, as lines for the check output. */
function inputLines(i: SkillInputs): string[] {
  const out: string[] = [];
  const a = i.arguments;
  if (!i.found) out.push("  Inputs: no section says what it needs before it can start");
  else if (!i.items.length) out.push("  Inputs: a section, with no list of what it needs");
  else {
    const opt = i.items.filter((x) => x.optional).length;
    const files = i.items.filter((x) => x.file).length;
    const extra = [opt ? `${opt} optional` : "", files ? `${files} ${files === 1 ? "is a file or link" : "are files or links"}` : ""].filter(Boolean).join(", ");
    out.push(`  Inputs: ${i.items.length}${extra ? ` (${extra})` : ""}: ${i.items.slice(0, 5).map((x) => `${x.label}${x.optional ? " (optional)" : ""}, line ${x.line}`).join("; ")}${i.items.length > 5 ? `; and ${i.items.length - 5} more` : ""}`);
    out.push(i.fallback.length ? `    says what it does when one is missing (line ${i.fallback[0]})` : "    does not say what it does when one is missing");
  }
  if (a.hint || a.names.length) out.push(`  Arguments: ${[a.hint ? `hint ${a.hint}` : "", a.names.length ? `named ${a.names.join(", ")}` : ""].filter(Boolean).join("; ")}`);
  else if (a.usedInBody) out.push("  Arguments: the body uses $ARGUMENTS, but no argument-hint tells a person what to type");
  return out;
}

/** The parts map as lines for the check output: where each part is, and which are not found. */
function partLines(parts: Part[]): string[] {
  if (!parts.length) return [];
  const where = (p: Part) =>
    p.spans
      .slice(0, 3)
      .map((s) => `${s.start === s.end ? `line ${s.start}` : `lines ${s.start}-${s.end}`}${p.name === "front matter" || p.name === "description" ? "" : ` ("${s.heading}")`}${s.template ? ", a template to fill" : ""}`)
      .join("; ") + (p.spans.length > 3 ? `; and ${p.spans.length - 3} more` : "");
  const found = parts.filter((p) => p.found);
  const missing = parts.filter((p) => !p.found).map((p) => p.name);
  return [
    "  Parts:",
    ...found.map((p) => `    ${p.name}: ${where(p)}`),
    ...(missing.length ? [`    not found: ${missing.join(", ")}`] : []),
  ];
}

/** What a skill's scripts can do, as lines for the check output: facts with their lines, no verdict. */
function scriptLines(scripts: ScriptPowers[]): string[] {
  if (!scripts.length) return [];
  const WHAT: Record<string, string> = {
    network: "can reach the network",
    programs: "starts programs",
    "writes-outside": "writes outside the skill and the project",
    environment: "reads environment variables or a secrets file",
    "unnamed-command": "runs a program the skill's text never names",
  };
  const off = scripts.filter((s) => !s.checked);
  const none = scripts.every((s) => !s.powers.length);
  const out = [
    `  Scripts: ${scripts.length}, read and never run${none && !off.length ? ". Read by fixed patterns, none shows a sign of reaching the network, starting a program, writing outside the project or reading the environment. Code that hides such a call would not show" : ""}${off.length ? `; ${off.length} in a language Rerunix does not read, not checked: ${off.map((s) => s.file).join(", ")}` : ""}`,
  ];
  for (const s of scripts) {
    for (const kind of Object.keys(WHAT)) {
      const hits = s.powers.filter((p) => p.kind === kind);
      if (!hits.length) continue;
      const first = hits[0];
      const named = kind === "programs" || kind === "unnamed-command" ? [...new Set(hits.map((h) => h.command).filter(Boolean))] : [];
      const extra = named.length ? `: ${named.slice(0, 5).join(", ")}${named.length > 5 ? ", …" : ""}` : "";
      out.push(`    ${s.file} ${WHAT[kind]}${extra} (line ${first.line}${hits.length > 1 ? ` and ${hits.length - 1} more` : ""}: ${first.code})`);
    }
  }
  return out;
}

function scanCmd(flags: Args["flags"]) {
  const result = scan();
  const file = writeScan(result);
  if (flags.json) {
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    return;
  }
  const out = [`Scanned ${result.root}`, `${result.skills.length} skills · ${result.jobs.length} jobs · ${result.problems.length} can't be read${result.skipped?.length ? ` · ${result.skipped.length} ${result.skipped.length === 1 ? "folder" : "folders"} skipped` : ""}`, ""];
  for (const s of result.sources) out.push(`  ${s.label.padEnd(16)} ${String(s.skillCount).padStart(3)} skills  ${s.path}`);
  if (result.jobs.length) {
    out.push("", "Jobs your skills claim:");
    for (const j of result.jobs.slice(0, 20)) out.push(`  ${j.title}  (${j.claims.map((c) => c.skillId).join(", ")})`);
    if (result.jobs.length > 20) out.push(`  …and ${result.jobs.length - 20} more`);
  }
  if (result.problems.length) {
    out.push("", "Can't read:");
    for (const p of result.problems) out.push(`  ${p.path}: ${p.problem}`);
  }
  if (result.skipped?.length) {
    out.push("", "Skipped folders:");
    for (const k of result.skipped) out.push(`  ${k.path}: ${k.reason}`);
  }
  out.push("", `Saved ${pretty(file)}. Open it with: npx rerunix`);
  process.stdout.write(out.join("\n") + "\n");
}

const KIND_WORD: Record<string, string> = { when: "When", input: "Input", step: "Step", rule: "Rule", output: "Output", promise: "Promise", unsorted: "Unsorted" };
const HOLD_WORD: Record<string, string> = { script: "Script", tool: "Tool", template: "Template", words: "Words only" };

function anatomyCmd(flags: Args["flags"]) {
  const result = scan();
  const want = typeof flags._arg === "string" ? flags._arg : "";
  if (flags.census) {
    const records = result.skills.flatMap((s) => {
      try {
        return [anatomyOfFile(s.id, absolute(s.path))];
      } catch {
        return [];
      }
    });
    process.stdout.write(anatomyCensus(records) + "\n");
    return;
  }
  if (!want) fail(`name a skill, such as: npx rerunix anatomy ${result.skills[0]?.id ?? "my-skill"}`);
  const skill = result.skills.find((s) => s.id === want) ?? result.skills.find((s) => s.name === want);
  if (!skill) {
    const near = result.skills.filter((s) => s.id.includes(want) || s.name.includes(want)).slice(0, 5);
    fail(`no skill named "${want}" here.${near.length ? ` Did you mean: ${near.map((s) => s.id).join(", ")}?` : ""}`);
  }
  let record;
  try {
    record = anatomyOfFile(skill.id, absolute(skill.path));
  } catch {
    fail(`can't read ${skill.path}.`);
  }
  const file = writeAnatomy(record);
  if (flags.tests) {
    const pack = makeTests(record, skill.name);
    const saved = writeTests(pack);
    if (flags.json) {
      process.stdout.write(JSON.stringify(pack, null, 2) + "\n");
      return;
    }
    process.stdout.write(
      [
        testsSummary(record, pack),
        "",
        "A test is filled from the line's own words and proven on made-up samples before it is kept.",
        "\"Never written\" runs on what Claude wrote. \"Step happened\" runs on what Claude did after it loaded the skill.",
        `Saved ${pretty(saved)}.`,
      ].join("\n") + "\n",
    );
    return;
  }
  if (flags.json) {
    process.stdout.write(JSON.stringify(record, null, 2) + "\n");
    return;
  }
  const out = [anatomySummary(record)];
  if (flags.lines) {
    out.push("");
    for (const l of record.lines) {
      const text = l.text.split("\n")[0];
      out.push(`  ${String(l.n).padStart(4)}  ${KIND_WORD[l.kind].padEnd(8)} ${HOLD_WORD[l.heldBy].padEnd(10)}  ${text.length > 90 ? text.slice(0, 89) + "…" : text}`);
    }
  }
  out.push(
    "",
    "\"Held by Script\" means the file names a script. It does not say the script ran.",
    `Saved ${pretty(file)}. See every line with: npx rerunix anatomy ${skill.id} --lines`,
  );
  process.stdout.write(out.join("\n") + "\n");
}

/** Session logs are outside the repo, so Rerunix asks once before it reads them, and remembers the answer. */
async function maySeeSessions(flags: Args["flags"]): Promise<boolean> {
  if (flags.yes) {
    answerSessionLogs(true);
    return true;
  }
  const saved = sessionLogsAllowed();
  if (saved !== undefined) return saved;
  const what =
    `Rerunix wants to read your Claude Code session logs in ${pretty(sessionsDir())}.\n` +
    `  It reads only the sessions that ran in this repo.\n` +
    `  It reads what Claude did and wrote: commands, edits and replies. It never keeps what you typed.\n` +
    `  It keeps only the lines that prove a finding, in .rerunix in this repo. Nothing leaves this machine.\n`;
  if (!process.stdin.isTTY) {
    process.stdout.write(`${what}Say yes with: npx rerunix sessions --yes\n`);
    return false;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(`${what}Read them? [y/N] `)).trim().toLowerCase();
  rl.close();
  const allowed = answer === "y" || answer === "yes";
  answerSessionLogs(allowed);
  return allowed;
}

const STATE_WORD: Record<LineState, string> = { followed: "Followed", broken: "Broken", skipped: "Skipped", "did-not-come-up": "Did not come up" };
const times = (n: number) => (n === 1 ? "1 session" : `${n} sessions`);

/**
 * Load tests. Rerunix prints the commands and never runs them: each one starts Claude and spends your tokens.
 * With --grade it reads the sessions those commands made, found by the session id each command sets.
 */
async function loadTestsCmd(flags: Args["flags"]) {
  const root = repoRoot();
  if (flags.grade) {
    if (!(await maySeeSessions(flags))) {
      if (sessionLogsAllowed() === false) process.stdout.write("Not read: you said no. Change it with: npx rerunix load-tests --grade --yes\n");
      return;
    }
    const grades = gradeLoadRuns(readLoadRuns(root), readSessions({ root }));
    process.stdout.write((flags.json ? JSON.stringify(grades, null, 2) : loadGradeText(grades)) + "\n");
    return;
  }
  const want = typeof flags._arg === "string" ? flags._arg : "";
  if (!want) fail("name a skill, such as: npx rerunix load-tests my-skill (or my-skill:d2 for one test, a,b for two skills)");
  const all = scan().skills;
  const picked = want.split(",").map((w) => w.trim()).filter(Boolean).map((w) => {
    const [name, testId] = w.split(":");
    const sk = all.find((s) => s.id === name) ?? all.find((s) => s.name === name);
    if (!sk) fail(`no skill named "${name}" here.`);
    const tests = (checkSkill(sk.id, absolute(sk.path)).report.descriptionTests ?? []).filter((t) => !testId || t.id === testId);
    if (testId && !tests.length) fail(`${name} has no test ${testId}. See them with: npx rerunix check ${name}`);
    return { id: sk.id, name: sk.name, tests };
  });
  const runs = planLoadRuns(root, picked);
  if (flags.json) return void process.stdout.write(JSON.stringify(runs.map((r) => ({ ...r, command: loadCommand(r) })), null, 2) + "\n");
  if (!runs.length) return void process.stdout.write("No proven load test for that skill. See why with: npx rerunix check " + picked[0].id + "\n");
  process.stdout.write([
    `${runs.length} load ${runs.length === 1 ? "test" : "tests"}. Each command starts Claude in this folder with one phrase, so each one spends your tokens.`,
    "Rerunix does not run them. Plan mode keeps Claude from editing files, and one turn is enough to see which skill it loads.",
    "",
    ...runs.map((r) => `# ${r.skillName} ${r.testId}\n${loadCommand(r)}`),
    "",
    "Then read the results with: npx rerunix load-tests --grade",
  ].join("\n") + "\n");
}

async function observeCmd(flags: Args["flags"]) {
  if (flags.forget) {
    const n = forgetEvidence();
    process.stdout.write(n ? `Deleted the proof lines of ${n === 1 ? "1 skill" : `${n} skills`} from .rerunix/evidence.\n` : "Nothing to delete: Rerunix kept no proof lines here.\n");
    return;
  }
  if (flags["skill-only"]) {
    const all = scan().skills;
    const name = typeof flags._arg === "string" ? flags._arg : "";
    if (!name) fail(`name a skill, such as: npx rerunix observe ${all[0]?.id ?? "my-skill"} --skill-only`);
    const sk = all.find((s) => s.id === name) ?? all.find((s) => s.name === name);
    if (!sk) fail(`no scanned skill named "${name}" here.`);
    const found = skillFindingsOfFile(sk.id, absolute(sk.path));
    process.stdout.write((flags.json ? JSON.stringify(found, null, 2) : skillFindingsText(found)) + "\n");
    return;
  }
  if (!(await maySeeSessions(flags))) {
    if (sessionLogsAllowed() === false) process.stdout.write("Not read: you said no. Change it with: npx rerunix observe --yes\n");
    return;
  }
  const scanned = scan().skills;
  const sessions = readSessions({ root: repoRoot() });
  const want = typeof flags._arg === "string" ? flags._arg : "";

  if (!want) {
    const rows = loadedOverview(sessions, scanned.map((s) => ({ name: s.name, file: absolute(s.path) })));
    if (flags.json) return void process.stdout.write(JSON.stringify({ sessions: sessions.length, skills: rows }, null, 2) + "\n");
    if (!sessions.length) return void process.stdout.write(`No Claude Code sessions of this repo in ${pretty(sessionsDir())}.\n`);
    const out = [`${times(sessions.length)} of ${pretty(repoRoot())} · ${rows.length} skills loaded`, ""];
    const missing = rows.filter((r) => r.match === "not-scanned");
    if (missing.length) {
      out.push("Loaded, but not among the skills scanned here. Some ship with Claude Code or a plugin. To observe one, add the folder it lives in as a source:");
      for (const r of missing) out.push(`  ${r.name}  loaded in ${r.sessions} of ${times(sessions.length)}`);
      out.push("");
    }
    for (const r of rows.filter((x) => x.match !== "not-scanned")) {
      const who = [r.byClaude ? `${r.byClaude} by Claude` : "", r.byPerson ? `${r.byPerson} by you` : ""].filter(Boolean).join(", ");
      out.push(`  ${r.name}  loaded in ${r.sessions} of ${times(sessions.length)} (${who})${r.match === "which-copy-unknown" ? ` · ${scanned.filter((s) => s.name === r.name || s.name === r.name.slice(r.name.lastIndexOf(":") + 1)).length} scanned skills share this name, which copy is unknown` : ""}`);
    }
    if (!rows.length) out.push("No skill was loaded in these sessions.");
    else out.push("", "See one skill line by line: npx rerunix observe <skill>");
    return void process.stdout.write(out.join("\n") + "\n");
  }

  const skill = scanned.find((s) => s.id === want) ?? scanned.find((s) => s.name === want);
  if (!skill) fail(`no scanned skill named "${want}" here. List what was loaded with: npx rerunix observe`);
  const copies = scanned.filter((s) => s.name === skill.name).map((s) => ({ name: s.name, file: absolute(s.path) }));
  const r = observeSkill({ id: skill.id, name: skill.name, file: absolute(skill.path) }, { sessions, copies });
  const around = afterLoadOfFile({ id: skill.id, name: skill.name, file: absolute(skill.path) }, sessions, copies, repoRoot());
  if (flags.json) return void process.stdout.write(JSON.stringify({ ...r, afterLoad: around }, null, 2) + "\n");
  const out = [`${r.skillId} · loaded in ${times(r.loadedIn)} of this repo · ${r.judged} judged`];
  const why = new Map<string, number>();
  for (const n of r.notJudged) why.set(n.reason, (why.get(n.reason) ?? 0) + 1);
  for (const [reason, n] of why) out.push(`  Not judged: ${times(n)}, ${reason === "skill changed since" ? "the SKILL.md changed after they ran" : "the skill was loaded after a compaction"}`);
  if (r.copyUnknown) out.push(`  Not judged: ${times(r.copyUnknown)}, ${copies.length} scanned skills share this name and the log does not say which copy was loaded`);
  out.push("");
  if (!r.lines.length) out.push("No check fits any line of this skill yet.");
  for (const l of r.lines) {
    out.push(`line ${l.n}  ${l.text.length > 96 ? l.text.slice(0, 95) + "…" : l.text}`);
    if (l.check === "never-written") {
      out.push(`  must never be written: ${l.target}`);
      if (r.judged) {
        out.push(`  Broken in ${l.counts.broken} of ${r.judged} · Not written in ${l.counts.followed} of ${r.judged} · Did not come up in ${l.counts["did-not-come-up"]} of ${r.judged} (no edits and no long reply)`);
        for (const s of l.sessions) if (s.state === "broken") out.push(`    ${s.date}, turn ${s.turn}, ${s.file}: ${s.proof}`);
      }
      continue;
    }
    out.push(`  looks for: ${l.target}${l.conditional ? " (the line has a condition, so it is never counted as Skipped)" : ""}`);
    if (r.judged) {
      out.push(`  ${(["followed", "skipped", "did-not-come-up"] as LineState[]).map((st) => `${STATE_WORD[st]} in ${l.counts[st]} of ${r.judged}`).join(" · ")}`);
      for (const s of l.sessions) {
        if (s.state === "followed") out.push(`    ${s.date}, turn ${s.turn}: ${s.proof}`);
        if (s.state === "skipped") out.push(`    ${s.date}: ${s.editsAfterLoad === 1 ? "1 edit" : `${s.editsAfterLoad} edits`} after the load, and no run of it`);
      }
    }
  }
  out.push("", `Only says it: ${r.onlySaysIt.length} of ${r.lines.length + r.onlySaysIt.length} lines. No check fits them yet.`);
  if (r.judged && r.judged < 5) out.push(`Small sample: ${times(r.judged)}. Read the counts as examples, not as a rate.`);
  out.push("", ...afterLoadText(around));
  process.stdout.write(out.join("\n") + "\n");
}

async function sessionsCmd(flags: Args["flags"]) {
  if (flags.forget) {
    answerSessionLogs(false);
    process.stdout.write("Done. Rerunix will not read your session logs. Allow it again with: npx rerunix sessions --yes\n");
    return;
  }
  if (!(await maySeeSessions(flags))) {
    if (sessionLogsAllowed() === false) process.stdout.write("Not read: you said no. Change it with: npx rerunix sessions --yes\n");
    return;
  }
  const names = scan().skills.map((s) => ({ name: s.name, file: absolute(s.path) }));
  const everySession = readSessions({ root: repoRoot(), all: true });
  const sessions = everySession.filter((s) => s.replies > 0);
  const didNotRun = everySession.length - sessions.length;
  const rows = sessions.map((s) => ({
    date: s.startedAt.slice(0, 10),
    skillsListed: s.skillsListed.length,
    loaded: loadedSkills(s, names),
    commands: countOf(s, "command"),
    edits: countOf(s, "write"),
    compactions: s.compactions,
    subagentFiles: s.subagentFiles.length,
    models: s.models,
    versions: s.versions,
    lines: s.lines,
    notRead: s.notRead,
  }));
  if (flags.json) {
    process.stdout.write(JSON.stringify(rows, null, 2) + "\n");
    return;
  }
  const leftOut = didNotRun ? `${didNotRun === 1 ? "1 more session" : `${didNotRun} more sessions`} did not run: Claude gave no reply, for example after a failed sign-in. Left out.` : "";
  if (!rows.length) {
    process.stdout.write(`No Claude Code sessions of this repo in ${pretty(sessionsDir())}.${leftOut ? ` ${leftOut}` : ""}\n`);
    return;
  }
  const out = [`${rows.length} sessions of ${pretty(repoRoot())}`, ""];
  const unknown = new Set<string>();
  for (const r of rows) {
    const loaded = r.loaded.length
      ? r.loaded
          .map((l) => {
            if (l.match === "not-scanned") unknown.add(l.name);
            const note = l.match === "not-scanned" ? ", not scanned" : l.match === "which-copy-unknown" ? ", which copy is unknown" : "";
            return `${l.name} (${l.by === "claude" ? "by Claude" : "by you"}${l.loads > 1 ? `, ${l.loads} times` : ""}${note})`;
          })
          .join(", ")
      : "none";
    out.push(
      `${r.date}  ${r.models.join(", ") || "model unknown"} · Claude Code ${r.versions.join(", ") || "unknown"}`,
      `  Skills listed ${r.skillsListed} · loaded: ${loaded}`,
      `  Commands ${r.commands} · edits ${r.edits}${r.compactions ? ` · compactions ${r.compactions}` : ""}${r.subagentFiles ? ` · subagent files ${r.subagentFiles}` : ""}${r.notRead ? ` · lines not read ${r.notRead} of ${r.lines}` : ""}`,
    );
  }
  if (leftOut) out.push("", leftOut);
  if (unknown.size) out.push("", `Loaded, not scanned: ${[...unknown].sort().join(", ")}. Some ship with Claude Code or a plugin. To see one here, add the folder it lives in as a source.`);
  process.stdout.write(out.join("\n") + "\n");
}

async function mcp(flags: Args["flags"]) {
  if (flags["print-config"]) {
    process.stdout.write(
      `Add Rerunix to Claude Code in this repo:\n\n  claude mcp add rerunix -- npx rerunix mcp\n\nor put this in .mcp.json:\n\n${JSON.stringify(mcpConfig(), null, 2)}\n`,
    );
    return;
  }
  // Claude Desktop starts the connector outside any project: then Rerunix reads the person's own Claude skills.
  const { answerRoot } = await import("../src/mcp/home");
  const where = answerRoot(process.cwd(), { RERUNIX_ROOT: ownRoot });
  process.env.RERUNIX_ROOT = where.root;
  if (where.chat) process.env.RERUNIX_CHAT = "1";
  const { startMcp } = await import("../src/mcp/server");
  await startMcp(dataMode(flags), VERSION);
}

async function doctorCmd(flags: Args["flags"]) {
  if (!(await maySeeSessions(flags))) {
    if (sessionLogsAllowed() === false) process.stdout.write("Not read: you said no. Change it with: npx rerunix doctor --yes\n");
    return;
  }
  const skills = scan().skills.map((s) => ({ name: s.name, file: absolute(s.path) }));
  const a = doctorFor(repoRoot(), { allFolders: flags["all-folders"] === true, skills });
  if (a.state === "no-report") return void process.stdout.write(flags.json ? JSON.stringify(a, null, 2) + "\n" : a.next + "\n");
  if (flags.json) return void process.stdout.write(JSON.stringify(a.compare, null, 2) + "\n");
  process.stdout.write(doctorText(a.compare).join("\n") + "\n");
}

async function historyCmd(flags: Args["flags"]) {
  const all = scan().skills;
  const name = typeof flags._arg === "string" ? flags._arg : "";
  if (!name) fail(`name a skill, such as: npx rerunix history ${all[0]?.id ?? "my-skill"}`);
  const sk = all.find((s) => s.id === name) ?? all.find((s) => s.name === name);
  if (!sk) fail(`no scanned skill named "${name}" here.`);
  if (flags.yes) answerSessionLogs(true);
  const h = historyFor({ id: sk.id, file: absolute(sk.path) });
  process.stdout.write(flags.json ? JSON.stringify(h, null, 2) + "\n" : historyText(h).join("\n") + "\n");
}

async function judgeCmd(flags: Args["flags"]) {
  const all = scan().skills;
  const name = typeof flags._arg === "string" ? flags._arg : "";
  if (!name) fail(`name a skill, such as: npx rerunix judge ${all[0]?.id ?? "my-skill"} --log <session file>`);
  const sk = all.find((s) => s.id === name) ?? all.find((s) => s.name === name);
  if (!sk) fail(`no scanned skill named "${name}" here.`);
  if (typeof flags.log !== "string") {
    const kept = readRuns(sk.id);
    const buckets = summarize(kept);
    const sides = sideBySide(kept);
    process.stdout.write(flags.json ? JSON.stringify(buckets, null, 2) + "\n" : [...summaryText(sk.name, buckets), ...(buckets.some((b) => b.bucket !== "live") ? sideBySideText(sides) : [])].join("\n") + "\n");
    return;
  }
  const session = readSessionFile(path.resolve(flags.log));
  if (!session) fail(`can't read the log ${flags.log}.`);
  const v = judgeRun(judgeContext({ id: sk.id, name: sk.name, file: absolute(sk.path) }), { session, source: flags.live ? "live" : "staged", side: flags.without ? "without" : "with", ...(typeof flags.case === "string" ? { case: flags.case } : {}) });
  saveRuns(sk.id, [v]);
  process.stdout.write(flags.json ? JSON.stringify(v, null, 2) + "\n" : verdictText(v).join("\n") + "\nKept in .rerunix/runs/. See all: npx rerunix judge " + sk.id + "\n");
}

async function hooksCmd(flags: Args["flags"]) {
  const root = repoRoot();
  const what = typeof flags._arg === "string" ? flags._arg : "status";
  if (what === "status") {
    const status = hookStatus(root);
    // What the hooks did comes from the session logs, so it is shown only when the person allowed reading them.
    const allowed = flags.yes === true || sessionLogsAllowed() === true ? await maySeeSessions(flags) : false;
    const proof = allowed ? hookProof(readSessions({ root, all: true })) : null;
    if (flags.json) {
      process.stdout.write(JSON.stringify({ status, proof }, null, 2) + "\n");
      return;
    }
    const lines = statusText(status);
    lines.push("", ...(proof ? proofText(proof, pretty) : ["What the hooks did shows here once Rerunix may read this repo's session logs: npx rerunix hooks status --yes"]));
    process.stdout.write(lines.join("\n") + "\n");
    return;
  }
  if (what !== "install" && what !== "uninstall") fail(`hooks takes install, uninstall or status, not "${what}".`);
  const r = what === "install" ? installHooks(root, { bin: path.resolve(process.argv[1]), strict: flags.strict === true }) : uninstallHooks(root);
  if (!r.ok) fail(r.why);
  if (what === "uninstall") {
    process.stdout.write(r.removed ? `Took ${r.removed} Rerunix hook${r.removed === 1 ? "" : "s"} out of ${r.file}. Other hooks are untouched.\n` : "Rerunix's hooks were not installed here. Nothing changed.\n");
    return;
  }
  const lines = [`Installed in ${r.file}, your personal settings for this repo:`, ...HOOKS.map((h) => `  ${h.name}: ${h.what}`)];
  lines.push(flags.strict === true ? "Strict mode is on: Claude is sent back once when it says it ran something, or that it is done, and the log doesn't back it." : "They inform Claude and never block it. Add --strict to also stop a claim the log doesn't back.");
  lines.push("Verdicts are kept in .rerunix/runs/. See them with: npx rerunix judge <skill>. Start a new Claude Code session for the hooks to apply.");
  process.stdout.write(lines.join("\n") + "\n");
}

function evalsCmd(flags: Args["flags"]) {
  const what = typeof flags._arg === "string" ? flags._arg : "";
  if (what !== "export" && what !== "import") fail(`evals takes export or import, such as: npx rerunix evals export my-skill --prompt "Write a brief on moving the standup"`);
  const all = scan().skills;
  const name = typeof flags._extra === "string" ? flags._extra : "";
  const sk = all.find((s) => s.id === name) ?? all.find((s) => s.name === name);
  if (!sk) fail(name ? `no scanned skill named "${name}" here.` : `name a skill to ${what}.`);
  if (what === "import") return evalsImport(sk, flags);
  const runs = flags.runs === undefined ? 3 : Number(flags.runs);
  if (!Number.isInteger(runs) || runs < 1 || runs > 50) fail("--runs must be a whole number from 1 to 50.");
  const file = absolute(sk.path);
  const anatomy = anatomyOfFile(sk.id, file);
  const load = loadTestPack(sk.id, anatomy.skillHash);
  const pack = load.ok ? load.pack : makeTests(anatomy, sk.name);
  const many = (v: unknown) => (typeof v === "string" ? v.split("\u001f").map((p) => p.trim()).filter(Boolean) : []);
  const prompts = many(flags.prompt);
  const files = many(flags.files);
  const cases = casesFor(pack.fromDescription, prompts, many(flags.avoid));
  if (!cases.length) fail(`${sk.name}'s description gives no trigger phrase or job Rerunix could prove, so there is no prompt to stage. Give one in your words with --prompt "<task>".`);
  const { graders, notExported } = gradersFor(pack.tests, sk.name);
  const tools = toolsFor(pack.tests, path.dirname(file));
  const plan = { skillId: sk.id, name: sk.name, skillHash: anatomy.skillHash, testPack: pack.hash, runs, cases, graders, notExported, tools, ...(files.length ? { files } : {}) };
  let dir = "";
  try {
    dir = writeSuite(file, plan);
  } catch (e) {
    fail(`can't stage those files: ${(e as Error).message}`);
  }
  const staged = files.length ? filesUnder(files) : [];
  const lines = [`Wrote a plugin eval suite for ${sk.name} in ${pretty(dir)}:`, `  ${cases.length} case${cases.length === 1 ? "" : "s"}: ${cases.map((c) => `${c.name} (${c.from === "person" ? "your prompt" : c.kind === "loads" ? "from the description" : "the description rules it out"})`).join(", ")}`];
  lines.push(`  ${graders.length} grader${graders.length === 1 ? "" : "s"} from proven tests: ${graders.map((g) => (g.n ? `line ${g.n}` : "skill loaded")).join(", ")}`);
  for (const x of notExported) lines.push(`  Line ${x.n} is judged when the runs come back: ${x.why}`);
  lines.push(`  Each case may use: ${tools.allowed.join(", ")}. Plugin eval refuses any other tool.`);
  if (staged.length) lines.push(`  Each run starts with ${staged.length} file${staged.length === 1 ? "" : "s"} from ${files.join(", ")}, put in place by a script in each case (fixture.sh), which you can read first.`);
  for (const o of tools.outside.filter((x) => !staged.some((f) => f.rel === x.path || f.rel.startsWith(x.path.replace(/\/?$/, "/")))))
    lines.push(`  Line ${o.n} names ${o.path}, which is not in the skill's folder. Each run starts in an empty folder, so that step can't work there. Give it with --files ${o.path}, or expect the step to fail.`);
  lines.push("", `Running it starts ${runCount(plan)} Claude Code runs on your account (each case ${runs} times with the skill and ${runs} without), so it spends tokens. Rerunix doesn't run it. When you want to, run:`, `  ${evalCommand(dir, runs, tools.gated, undefined, staged.length > 0)}`);
  if (staged.length) lines.push("--scaffold runs each case's fixture.sh on your machine, outside Claude's sandbox, to put the files in place.");
  lines.push("--trust-plugin says you trust this folder: it holds a copy of your skill and the graders Rerunix wrote, which you can read first.");
  lines.push("--allow-tools grants only what the skill's steps need. --no-publish keeps the report on this machine. --keep-temp keeps each run's log, which import reads.");
  lines.push(`Then judge the runs: npx rerunix evals import ${sk.id}`);
  // Which Claude Code is newest here comes from the session logs, and only when the person allowed reading them. Rerunix never runs claude itself.
  const newest = sessionLogsAllowed() === true ? readSessions({ root: repoRoot(), all: true }).flatMap((s) => s.versions).reduce<string | null>((a, v) => (!a || newerVersion(v, a) ? v : a), null) : null;
  lines.push("", exportVersionNote(newest));
  process.stdout.write(lines.join("\n") + "\n");
}

function evalsImport(sk: { id: string; name: string; path: string }, flags: Args["flags"]) {
  const file = typeof flags.result === "string" ? path.resolve(flags.result) : path.join(evalsDir(sk.id), "result.json");
  if (!fs.existsSync(file)) fail(`no plugin eval result at ${pretty(file)}. Run the command evals export printed, with --json, then import.`);
  const r = importResult(file, { id: sk.id, name: sk.name, file: absolute(sk.path) });
  if (r.verdicts.length) saveRuns(sk.id, r.verdicts);
  const lines = [`Judged ${r.verdicts.length} staged run${r.verdicts.length === 1 ? "" : "s"} of ${sk.name} from ${pretty(file)}, each from its own log.`];
  if (r.versionWarning) lines.push(r.versionWarning);
  for (const s of r.staysOut) lines.push(`  ${s.case} (${s.side} the skill): the skill ${s.loaded ? "loaded, though the description rules this prompt out" : "stayed out, as the description says"}.`);
  for (const d of r.disagree) lines.push(`  ${d.case}, run ${d.run} ${d.side} the skill: ${d.why}.`);
  for (const n of r.notRead) lines.push(`  ${n.case}, run ${n.run} ${n.side} the skill was not judged: ${n.why}`);
  const kept = readRuns(sk.id);
  lines.push("", ...summaryText(sk.name, summarize(kept)), ...sideBySideText(sideBySide(kept)));
  process.stdout.write(lines.join("\n") + "\n");
}

/** Called by Claude Code, not by people: reads the event on stdin and prints what Claude should know. Always exits 0. */
function hookCmd(flags: Args["flags"]) {
  let stdin = "";
  try {
    stdin = fs.readFileSync(0, "utf8");
  } catch {
    /* no input: nothing to judge */
  }
  const out = runHook(typeof flags._arg === "string" ? flags._arg : "", stdin, { strict: flags.strict === true });
  if (out) process.stdout.write(JSON.stringify(out) + "\n");
}

/** The root the person set themselves, before main fills it in with the current folder. */
let ownRoot: string | undefined;

export async function main(argv = process.argv.slice(2)) {
  process.env.NEXT_TELEMETRY_DISABLED = "1";
  ownRoot = process.env.RERUNIX_ROOT || undefined;
  process.env.RERUNIX_ROOT ??= process.cwd();
  const { cmd, flags } = parseArgs(argv);
  if (flags.version) return void process.stdout.write(`${VERSION}\n`);
  if (flags.help || cmd === "help") return void process.stdout.write(HELP);
  if (flags._extra && cmd !== "evals") fail(`unexpected "${String(flags._extra)}".`);
  if (cmd === "ui") return ui(flags);
  if (cmd === "scan") return scanCmd(flags);
  if (cmd === "check") return checkCmd(flags);
  if (cmd === "anatomy") return anatomyCmd(flags);
  if (cmd === "observe") return observeCmd(flags);
  if (cmd === "doctor") return doctorCmd(flags);
  if (cmd === "judge") return judgeCmd(flags);
  if (cmd === "history") return historyCmd(flags);
  if (cmd === "hooks") return await hooksCmd(flags);
  if (cmd === "evals") return evalsCmd(flags);
  if (cmd === "hook") return hookCmd(flags);
  if (cmd === "sessions") return sessionsCmd(flags);
  if (cmd === "load-tests") return loadTestsCmd(flags);
  if (cmd === "mcp") return mcp(flags);
  fail(`unknown command "${cmd}".`);
}
