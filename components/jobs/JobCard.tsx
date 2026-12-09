import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StateBadge } from "@/components/parts";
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
 * appear once the job has run.
 */
export function JobCard({ job, skills }: { job: Job; skills: Skill[] }) {
  const ran = Boolean(job.result);
  const claimants = job.claims.map((c) => ({ c, sk: skills.find((s) => s.id === c.skillId) }));
  const purpose = claimants.map(({ sk }) => sk?.purpose).find((p) => p && p.trim().length > 0);
  const source = namedSource(job.category);
  const none = sideLabel(job, null);
  return (
    <article className="rx-surface border rx-line rx-radius p-container flex flex-col gap-default h-full">
      <div className="flex flex-col gap-map-x1">
        <div className="flex items-start justify-between gap-tight">
          <p className="text-caption rx-muted pt-map-x1">{source ?? ""}</p>
          <span className="flex items-center gap-tight shrink-0">
            {job.uses > 0 && <span className="text-caption rx-muted">{plural(job.uses, "use")}</span>}
            <StateBadge state={job.state} count={job.state === "needs-rating" ? job.pendingRatings : undefined} />
          </span>
        </div>
        <h3 className="text-heading">
          <Link href={`/jobs/${job.id}`} className="rx-fg hover:underline underline-offset-4">
            {job.title}
          </Link>
        </h3>
        {purpose && <p className="text-body rx-muted line-clamp-2">{purpose}</p>}
      </div>
      <div className="flex flex-col gap-map-x1">
        <p className="text-caption rx-muted">{ran ? "With each skill, and without" : `${plural(job.claims.length, "skill")} claim it`}</p>
        <ul className="flex flex-col gap-map-x1">
          {claimants.map(({ c, sk }) => {
            const r = sideLabel(job, c.skillId);
            return (
              <li key={c.skillId} className="flex items-start justify-between gap-tight">
                <Link href={`/skills/${c.skillId}`} className="text-data font-data break-all hover:underline underline-offset-4">
                  {sk?.name ?? c.skillId}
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
      <div className="flex flex-wrap items-center justify-end gap-tight mt-auto pt-map-x2 border-t rx-line">
        {ran ? (
          <Button variant="primary" asChild>
            <Link href={`/jobs/${job.id}`}>See results</Link>
          </Button>
        ) : (
          <>
            <Button variant="ghost" asChild>
              <Link href={`/jobs/${job.id}`}>Open job</Link>
            </Button>
            <Button variant="primary" asChild>
              <Link href={`/jobs/${job.id}/run`}>Run with and without</Link>
            </Button>
          </>
        )}
      </div>
    </article>
  );
}
