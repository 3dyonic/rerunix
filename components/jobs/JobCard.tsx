import Link from "next/link";
import { BarChart3, Check, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SkillName, StateBadge } from "@/components/parts";
import { cn } from "@/design-system/src/lib/utils";
import { plural } from "@/lib/format";
import type { Job, Skill } from "@/src/api/schema";

export function sideLabel(job: Job, skillId: string | null): { text: string; best: boolean } {
  const side = job.result?.sides.find((s) => s.skillId === skillId);
  if (!side) return { text: "Not run", best: false };
  return { text: `${side.passed} of ${side.total}`, best: side.verdict === "best" };
}

/** A source worth naming: "Other" and "N sources" say nothing on a card. */
export function namedSource(label: string | undefined): string | null {
  if (!label || ["Other", "Not grouped", "From your skills"].includes(label) || /^\d+ sources$/.test(label)) return null;
  return label;
}

/**
 * One job: its title, a plain line on what it is (the first claiming skill's own purpose), the
 * skills that claim it in full, one status, and the next step. Scores and the no-skill side only
 * appear once the job has run. The whole card opens the job; Test is its one button.
 */
export function JobCard({ job, skills }: { job: Job; skills: Skill[] }) {
  const ran = Boolean(job.result);
  const claimants = job.claims.map((c) => ({ c, sk: skills.find((s) => s.id === c.skillId) }));
  const purpose = claimants.map(({ sk }) => sk?.purpose).find((p) => p && p.trim().length > 0);
  const source = namedSource(job.category);
  const none = sideLabel(job, null);
  return (
    <article className="relative rx-card p-container flex flex-col gap-default h-full rx-card-link">
      <div className="flex flex-col gap-map-x1">
        <div className="rx-card-top">
          <span className="rx-corner-float">
            <StateBadge state={job.state} count={job.state === "needs-rating" ? job.pendingRatings : undefined} />
          </span>
          <p className="text-caption rx-muted pt-map-x1">
            {[source, job.uses > 0 ? plural(job.uses, "use") : null].filter(Boolean).join(" · ")}
          </p>
        </div>
        <h3 className="text-heading">
          <Link href={`/jobs/${job.id}`} className="rx-fg rx-stretched">
            {job.title}
          </Link>
        </h3>
        {purpose && <p className="text-caption rx-muted line-clamp-2">{purpose}</p>}
      </div>
      <div className="flex flex-col gap-map-x1 rx-well">
        <p className="text-caption rx-muted">{ran ? "With each skill, and without" : `${plural(job.claims.length, "skill")} claim it`}</p>
        <ul className="flex flex-col gap-map-x1">
          {claimants.map(({ c, sk }) => {
            const r = sideLabel(job, c.skillId);
            return (
              <li key={c.skillId} className="flex items-start justify-between gap-tight">
                <Link href={`/skills/${c.skillId}`} className={cn("relative hover:underline underline-offset-4 rx-fg", ran ? "text-body" : "text-data font-data")}>
                  <SkillName name={sk?.name ?? c.skillId} />
                </Link>
                {ran && (
                  <span className={cn("text-label flex items-center gap-map-x1 whitespace-nowrap", r.best ? "rx-success" : "rx-fg")}>
                    {r.best && <Check className="size-[var(--size-icon)]" aria-label="Best" />}
                    {r.text}
                  </span>
                )}
              </li>
            );
          })}
          {ran && (
            <li className="flex items-start justify-between gap-tight">
              <span className="text-body rx-muted">Without a skill</span>
              <span className="text-label rx-fg whitespace-nowrap">{none.text}</span>
            </li>
          )}
        </ul>
      </div>
      <div className="relative flex items-center justify-end mt-auto pt-map-x2">
        {job.pendingRatings > 0 ? (
          <Button size="compact" className="rx-btn-sm" asChild>
            <Link href={`/jobs/${job.id}#rate`}>Rate now</Link>
          </Button>
        ) : ran ? (
          <Button variant="secondary" size="compact" className="rx-btn-sm" asChild>
            <Link href={`/jobs/${job.id}`}>
              <BarChart3 aria-hidden /> Results
            </Link>
          </Button>
        ) : (
          <Button variant="secondary" size="compact" className="rx-btn-sm" asChild>
            <Link href={`/test?job=${encodeURIComponent(job.id)}`} title="Run this job with each skill and without one, then compare">
              <FlaskConical aria-hidden /> Test
            </Link>
          </Button>
        )}
      </div>
    </article>
  );
}
