/**
 * How much of a long list one answer carries. A scan that reads the home folder and every installed plugin can find
 * hundreds of jobs and over a thousand skills; sent whole, list_jobs grew past what Claude reads and a card can hold.
 * The full lists stay in the app and in get_job; an answer carries the most-claimed jobs and says how many it left out.
 */
import { skillsWithNoJob, type Snapshot } from "../core/data";

/** Jobs in one list_jobs answer, and rows in the jobs card. */
export const JOBS_IN_ANSWER = 50;
export const JOBS_IN_CARD = 25;
/** Skills named under one job in list_jobs, and skills with no job named by name. */
export const SKILLS_PER_JOB = 5;
export const NO_JOB_NAMED = 10;
export const NO_JOB_IN_CARD = 5;

type Job = Snapshot["jobs"][number];

/** The jobs that match plain words in their id or title, every word, any case. No words: every job. */
export function matchJobs(jobs: Job[], query: string | undefined): Job[] {
  const words = (query ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (!words.length) return jobs;
  return jobs.filter((j) => {
    const hay = `${j.id} ${j.title}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** The first jobs to show. When they all fit, the scan's own order; when not, the most-claimed first, ties in scan order. */
export function topJobs(jobs: Job[], limit: number): Job[] {
  if (jobs.length <= limit) return jobs;
  return jobs
    .map((j, i) => ({ j, i }))
    .sort((a, b) => b.j.claims.length - a.j.claims.length || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.j);
}

/** What list_jobs answers: the counts, the first jobs with their first skills, and a few of the skills that name no job. */
export function jobsAnswer(s: Pick<Snapshot, "jobs" | "skills">, rawQuery?: string) {
  const query = rawQuery?.trim() || undefined;
  const matched = matchJobs(s.jobs, query);
  const shown = topJobs(matched, JOBS_IN_ANSWER);
  const noJob = skillsWithNoJob(s);
  const left = matched.length - shown.length;
  return {
    total: s.jobs.length,
    ...(query ? { query, matched: matched.length } : {}),
    shown: shown.length,
    ...(left > 0
      ? { more: `${left} more ${left === 1 ? "job is" : "jobs are"} not listed here. Pass query to find one by words in its id or title, or open the Jobs page in the Rerunix app for all of them.` }
      : {}),
    jobs: shown.map((j) => ({
      id: j.id,
      title: j.title,
      category: j.category,
      state: j.state,
      skills: j.claims.slice(0, SKILLS_PER_JOB).map((c) => c.skillId),
      skillCount: j.claims.length,
      verdict: j.result?.title ?? null,
    })),
    noJobFoundYetTotal: noJob.length,
    noJobFoundYet: noJob.slice(0, NO_JOB_NAMED),
  };
}
