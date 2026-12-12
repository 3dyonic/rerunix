import Link from "next/link";
import { BarChart3, Check, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SkillName, StateBadge } from "@/components/parts";
import { sideLabel } from "@/components/jobs/JobCard";
import { cn } from "@/design-system/src/lib/utils";
import { plural } from "@/lib/format";
import type { Job, Skill } from "@/src/api/schema";
import { jobNotChecked } from "@/src/core/not-checked";

/** The one next step for a job: rate what is waiting, read the results, or test it. */
export function JobAction({ job }: { job: Job }) {
  if (job.pendingRatings > 0)
    return (
      <Button size="compact" className="rx-btn-sm" asChild>
        <Link href={`/jobs/${job.id}#rate`}>Rate now</Link>
      </Button>
    );
  if (job.result)
    return (
      <Button variant="secondary" size="compact" className="rx-btn-sm" asChild>
        <Link href={`/jobs/${job.id}`}>
          <BarChart3 aria-hidden /> Results
        </Link>
      </Button>
    );
  return (
    <Button variant="secondary" size="compact" className="rx-btn-sm" asChild>
      <Link href={`/test?job=${encodeURIComponent(job.id)}`} title="Run this job with each skill and without one, then compare">
        <FlaskConical aria-hidden /> Test
      </Link>
    </Button>
  );
}

function Badge({ job }: { job: Job }) {
  return <StateBadge state={job.state} count={job.state === "needs-rating" ? job.pendingRatings : undefined} />;
}

/**
 * A job that two or more skills claim. This is the card worth the room:
 * the sides are laid out next to each other, with the no-skill baseline as the last one.
 */
export function SharedJobCard({ job, skills }: { job: Job; skills: Skill[] }) {
  const ran = Boolean(job.result);
  const none = sideLabel(job, null);
  return (
    <article className="relative rx-card p-container flex flex-col gap-default rx-card-link">
      <div className="flex flex-wrap items-start justify-between gap-tight">
        <h3 className="text-heading min-w-0">
          <Link href={`/jobs/${job.id}`} className="rx-fg rx-stretched">
            {job.title}
          </Link>
        </h3>
        <Badge job={job} />
      </div>
      <p className="text-body rx-muted rx-measure">
        {ran
          ? `${plural(job.claims.length, "skill")} say they do this job. Here is how each one did, and how Claude did with no skill.`
          : `${plural(job.claims.length, "skill")} say they do this job. A test shows which one does it better, and whether either beats no skill.`}
      </p>
      <ul className="grid gap-tight rx-sides">
        {job.claims.map((c) => {
          const sk = skills.find((s) => s.id === c.skillId);
          const r = sideLabel(job, c.skillId);
          return (
            <li key={c.skillId} className="rx-well flex flex-col gap-map-x1 min-w-0">
              <span className="text-caption rx-muted">Skill</span>
              <Link href={`/skills/${c.skillId}`} className="relative text-data font-data rx-fg hover:underline underline-offset-4 w-fit max-w-full">
                <SkillName name={sk?.name ?? c.skillId} />
              </Link>
              {ran && (
                <span className={cn("text-label flex items-center gap-map-x1", r.best ? "rx-success" : "rx-fg")}>
                  {r.best && <Check className="size-[var(--size-icon)]" aria-label="Best" />}
                  {r.text}
                </span>
              )}
            </li>
          );
        })}
        <li className="rx-well flex flex-col gap-map-x1 min-w-0">
          <span className="text-caption rx-muted">The baseline</span>
          <span className="text-label rx-fg">No skill</span>
          {ran && <span className="text-label rx-fg">{none.text}</span>}
        </li>
      </ul>
      {!ran && <p className="text-caption rx-muted">{jobNotChecked(job)}</p>}
      <div className="relative flex justify-end">
        <JobAction job={job} />
      </div>
    </article>
  );
}

/**
 * Jobs that only one skill claims, as one compact list grouped by that skill. There is nothing to
 * compare between skills here, so a row is enough: the job, its state, and the next step.
 */
export function OneSkillJobs({ jobs, skills, totals }: { jobs: Job[]; skills: Skill[]; totals?: Record<string, number> }) {
  const groups: { skillId: string; jobs: Job[] }[] = [];
  for (const j of jobs) {
    const id = j.claims[0]?.skillId ?? "";
    const g = groups.find((x) => x.skillId === id);
    if (g) g.jobs.push(j);
    else groups.push({ skillId: id, jobs: [j] });
  }
  return (
    <div className="rx-card px-container flex flex-col">
      {groups.map((g) => {
        const sk = skills.find((s) => s.id === g.skillId);
        return (
          <section key={g.skillId} aria-label={sk?.name ?? g.skillId} className="rx-job-group">
            <div className="flex items-center justify-between gap-tight rx-row">
              <Link href={`/skills/${g.skillId}`} className="text-data font-data rx-muted hover:underline underline-offset-4 min-w-0">
                <SkillName name={sk?.name ?? g.skillId} />
              </Link>
              <span className="text-caption rx-muted whitespace-nowrap">{plural(totals?.[g.skillId] ?? g.jobs.length, "job")}</span>
            </div>
            <ul>
              {g.jobs.map((j) => (
                <li key={j.id} className="rx-job-row flex flex-wrap items-center justify-between gap-tight py-map-x2">
                  <span className="flex flex-col min-w-0 flex-1">
                    <Link href={`/jobs/${j.id}`} className="text-label rx-fg hover:underline underline-offset-4">
                      {j.title}
                    </Link>
                    {!j.result && <span className="text-caption rx-muted">{jobNotChecked(j)}</span>}
                  </span>
                  <span className="flex items-center gap-tight">
                    <Badge job={j} />
                    <JobAction job={j} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** Singles in list order, but with each skill's jobs kept together (first appearance decides the order). */
export function groupedBySkill(jobs: Job[]): Job[] {
  const order: string[] = [];
  const by = new Map<string, Job[]>();
  for (const j of jobs) {
    const id = j.claims[0]?.skillId ?? "";
    if (!by.has(id)) {
      by.set(id, []);
      order.push(id);
    }
    by.get(id)!.push(j);
  }
  return order.flatMap((id) => by.get(id)!);
}
