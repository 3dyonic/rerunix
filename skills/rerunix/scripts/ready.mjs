#!/usr/bin/env node
// Says whether Rerunix can answer in this repo yet, and what the person must do first if not.
// Usage: node ready.mjs [--json]   (in the repo, or with RERUNIX_ROOT set to it)
// Reads only the .rerunix folder. Sends nothing anywhere, runs no model, spends no tokens.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const NOT_SCANNED = "Nothing is scanned yet. Ask the person to run: npx rerunix scan";
export const SESSIONS_REFUSED =
  'The person said no to reading past sessions, so get_real_use and get_skill_doctor answer "not allowed". Do not ask again unless they bring it up.';
export const SESSIONS_NOT_ASKED =
  "Reading past sessions is not allowed yet. If the person wants to know what Claude did with a skill, they can allow it on the skill's Real use page in the Rerunix app, or run: npx rerunix sessions --yes";

export function readiness(scan, config) {
  const allowed = config?.sessionLogs?.allowed;
  const next = [];
  if (!scan) next.push(NOT_SCANNED);
  if (allowed !== true) next.push(allowed === false ? SESSIONS_REFUSED : SESSIONS_NOT_ASKED);
  return {
    scanned: !!scan,
    scannedAt: scan?.scannedAt ?? null,
    skills: Array.isArray(scan?.skills) ? scan.skills.length : 0,
    jobs: Array.isArray(scan?.jobs) ? scan.jobs.length : 0,
    sessionsAllowed: allowed === true,
    next,
  };
}

const read = (root, f) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, ".rerunix", f), "utf8"));
  } catch {
    return null;
  }
};

/** True when this file is the one node was asked to run, even through a link such as /tmp. */
const runDirectly = () => {
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};

if (runDirectly()) {
  const root = process.env.RERUNIX_ROOT || process.cwd();
  const r = readiness(read(root, "scan.json"), read(root, "config.json"));
  if (process.argv.includes("--json")) console.log(JSON.stringify(r, null, 2));
  else {
    console.log(r.scanned ? `Scanned ${r.scannedAt}: ${r.skills} skills, ${r.jobs} jobs.` : "Not scanned.");
    console.log(`Reading past sessions: ${r.sessionsAllowed ? "allowed" : "not allowed"}.`);
    for (const n of r.next) console.log(`Next: ${n}`);
  }
  process.exitCode = r.scanned ? 0 : 1;
}
