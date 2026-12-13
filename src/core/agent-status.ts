/**
 * Whether Rerunix can answer in this repo yet, and what the person must do first if not. Read from the
 * scan and the settings in .rerunix/ only. The Rerunix skill ships the same rule as scripts/ready.mjs.
 */

export interface AgentStatus {
  scanned: boolean;
  scannedAt: string | null;
  skills: number;
  jobs: number;
  sessionsAllowed: boolean;
  sample: boolean;
  /** Steps the person can take, in plain words. Empty when nothing is missing. */
  next: string[];
}

export const NOT_SCANNED = "Nothing is scanned yet. Ask the person to run: npx rerunix scan";
export const SESSIONS_REFUSED =
  'The person said no to reading past sessions, so get_real_use and get_skill_doctor answer "not allowed". Do not ask again unless they bring it up.';
export const SESSIONS_NOT_ASKED =
  "Reading past sessions is not allowed yet. If the person wants to know what Claude did with a skill, they can allow it on the skill's Real use page in the Rerunix app, or run: npx rerunix sessions --yes";
export const SAMPLE_ON = "Sample data is on: every answer is about a made-up repo. The person can turn it off in the Rerunix app.";

export function agentStatus(
  scan: { scannedAt?: string; skills?: unknown[]; jobs?: unknown[] } | null,
  sessionsAllowed: boolean | undefined,
  sample = false,
): AgentStatus {
  const next: string[] = [];
  if (sample) next.push(SAMPLE_ON);
  else if (!scan) next.push(NOT_SCANNED);
  if (sessionsAllowed !== true) next.push(sessionsAllowed === false ? SESSIONS_REFUSED : SESSIONS_NOT_ASKED);
  return {
    scanned: !!scan,
    scannedAt: scan?.scannedAt ?? null,
    skills: Array.isArray(scan?.skills) ? scan.skills.length : 0,
    jobs: Array.isArray(scan?.jobs) ? scan.jobs.length : 0,
    sessionsAllowed: sessionsAllowed === true,
    sample,
    next,
  };
}
