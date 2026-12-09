import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Category, inkFor, NoSkillMark, SkillMark, StateBadge, Uses } from "@/components/parts";
import { cn } from "@/design-system/src/lib/utils";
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
      <div className={cn("flex items-center justify-between gap-default border-b pb-map-x2", inkFor(job.category))}>
        <Category name={job.category} />
        <Uses n={job.uses} />
      </div>
      <div className="flex flex-col gap-map-x1">
        <h3 className="text-heading">
          <Link href={`/jobs/${job.id}`} className="rx-fg hover:underline underline-offset-4">
            {job.title}
          </Link>
        </h3>
        <p className="text-caption rx-muted">Claimed by {plural(job.claims.length, "skill")}</p>
      </div>
      <ul className="flex flex-col gap-tight pt-map-x2">
        {job.claims.map((c) => {
          const sk = skills.find((s) => s.id === c.skillId);
          const r = sideLabel(job, c.skillId);
          return (
            <li key={c.skillId} className="flex items-center justify-between gap-tight">
              <span className="flex items-center gap-tight min-w-0">
                <SkillMark name={sk?.name ?? c.skillId} size="small" />
                <span className="text-label font-normal truncate">{sk?.name ?? c.skillId}</span>
              </span>
              <span className={cn("text-label flex items-center gap-map-x1 whitespace-nowrap", r.best ? "rx-success" : "rx-fg")}>
                {r.best && <Check className="size-[var(--size-icon)]" aria-label="Best" />}
                {r.text}
              </span>
            </li>
          );
        })}
        <li className="flex items-center justify-between gap-tight">
          <span className="flex items-center gap-tight">
            <NoSkillMark />
            <span className="text-label font-normal rx-muted">Without a skill</span>
          </span>
          <span className="text-label rx-fg whitespace-nowrap">{none.text}</span>
        </li>
      </ul>
      <div className="flex items-center justify-between gap-default mt-auto pt-default">
        <StateBadge state={job.state} count={job.state === "needs-rating" ? job.pendingRatings : undefined} />
        <Button variant="ghost" asChild>
          <Link href={`/jobs/${job.id}`}>Open job</Link>
        </Button>
      </div>
    </article>
  );
}
