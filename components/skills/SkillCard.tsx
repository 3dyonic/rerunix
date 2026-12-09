import Link from "next/link";
import { Badge } from "@ds/badge";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StateBadge } from "@/components/parts";
import { namedSource } from "@/components/jobs/JobCard";
import { plural } from "@/lib/format";
import type { Job, Skill } from "@/src/api/schema";

const MAX_JOBS = 3;

/** One skill on the index: its source, name, what it does, the jobs it claims, one status, and Open skill. */
export function SkillCard({ skill, jobs }: { skill: Skill; jobs: Job[]; sample: boolean }) {
  const mine = jobs.filter((j) => j.claims.some((c) => c.skillId === skill.id));
  const source = namedSource(skill.origin?.label ?? (skill.maker !== "Unknown" ? skill.maker : undefined));
  return (
    <article className="rx-surface border rx-line rx-radius p-container flex flex-col gap-default h-full">
      <div className="flex flex-col gap-map-x1 min-w-0">
        <div className="flex items-start justify-between gap-tight">
          <p className="text-caption rx-muted pt-map-x1">{source ?? ""}</p>
          <span className="flex items-center gap-tight shrink-0">
            {skill.uses > 0 && <span className="text-caption rx-muted">{plural(skill.uses, "use")}</span>}
            <StateBadge state={skill.state} />
          </span>
        </div>
        <h3 className="text-heading font-data break-all">
          <Link href={`/skills/${skill.id}`} className="rx-fg hover:underline underline-offset-4">
            {skill.name}
          </Link>
        </h3>
        <p className="text-body rx-muted line-clamp-2">{skill.problem ?? (skill.purpose || skill.description)}</p>
      </div>
      {mine.length > 0 ? (
        <ul className="flex flex-wrap gap-map-x1" aria-label="Jobs it claims">
          {mine.slice(0, MAX_JOBS).map((j) => {
            const best = j.result?.sides.find((s) => s.skillId === skill.id)?.verdict === "best";
            return (
              <li key={j.id}>
                <Badge tone={best ? "success" : "neutral"}>
                  {best && <Check aria-label="Best for this job" />}
                  {j.title}
                </Badge>
              </li>
            );
          })}
          {mine.length > MAX_JOBS && (
            <li>
              <Badge tone="neutral">+ {mine.length - MAX_JOBS} more jobs</Badge>
            </li>
          )}
        </ul>
      ) : (
        <p className="text-caption rx-muted">{skill.problem ? "Fix the front matter, then rescan." : "Names no job in its description."}</p>
      )}
      <div className="flex items-center justify-end gap-tight mt-auto pt-map-x2 border-t rx-line">
        <Button variant="secondary" asChild>
          <Link href={`/skills/${skill.id}`}>Open skill</Link>
        </Button>
      </div>
    </article>
  );
}
