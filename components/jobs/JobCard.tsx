import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SkillMark, StateBadge } from "@/components/parts";
import { plural } from "@/lib/format";
import type { Job, Skill } from "@/src/api/schema";

export function sideLabel(job: Job, skillId: string | null): { text: string; best: boolean } {
  const side = job.result?.sides.find((s) => s.skillId === skillId);
  if (!side) return { text: "Not run", best: false };
  return { text: `${side.passed} of ${side.total}`, best: side.verdict === "best" };
}

export function JobCard({ job, skills }: { job: Job; skills: Skill[] }) {
  const none = sideLabel(job, null);
  return (
    <article className="rx-surface border rx-line rx-radius p-container flex flex-col gap-default h-full">
      <div className="flex items-start justify-between gap-default">
        <p className="text-caption rx-muted">#{job.category}</p>
        <p className="flex flex-col items-end">
          <span className="text-title font-data">{job.uses}</span>
          <span className="text-caption rx-muted">uses</span>
        </p>
      </div>
      <div className="flex flex-col gap-map-x1">
        <h3 className="text-heading">
          <Link href={`/jobs/${job.id}`} className="hover:underline underline-offset-4">
            {job.title}
          </Link>
        </h3>
        <p className="text-caption rx-muted">Claimed by {plural(job.claims.length, "skill")}</p>
      </div>
      <ul className="flex flex-col border-t rx-line">
        {job.claims.map((c) => {
          const sk = skills.find((s) => s.id === c.skillId);
          const r = sideLabel(job, c.skillId);
          return (
            <li key={c.skillId} className="flex items-center justify-between gap-tight border-b rx-line py-map-x2">
              <span className="flex items-center gap-tight min-w-0">
                <SkillMark name={sk?.name ?? c.skillId} size="small" />
                <span className="text-label truncate">{sk?.name ?? c.skillId}</span>
              </span>
              <span className={`text-data font-data flex items-center gap-map-x1 ${r.best ? "rx-success" : "rx-muted"}`}>
                {r.best && <Check className="size-[var(--size-icon)]" aria-label="Best" />}
                {r.text}
              </span>
            </li>
          );
        })}
        <li className="flex items-center justify-between gap-tight py-map-x2">
          <span className="text-label rx-muted">Without a skill</span>
          <span className="text-data font-data rx-muted">{none.text}</span>
        </li>
      </ul>
      <div className="flex items-center justify-between gap-default mt-auto">
        <StateBadge state={job.state} count={job.state === "needs-rating" ? job.pendingRatings : undefined} />
        <Button variant="ghost" asChild>
          <Link href={`/jobs/${job.id}`}>Open job</Link>
        </Button>
      </div>
    </article>
  );
}
