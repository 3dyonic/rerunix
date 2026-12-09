import Link from "next/link";
import { Badge } from "@ds/badge";
import { Check, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Category, inkFor, SkillMark, StateBadge, Uses } from "@/components/parts";
import { cn } from "@/design-system/src/lib/utils";
import type { Job, Skill } from "@/src/api/schema";

const MAX_JOBS = 3;

/** One skill on the index (Figma 2.2): category and uses, mark and name, what it does, its jobs, state. */
export function SkillCard({ skill, jobs, sample }: { skill: Skill; jobs: Job[]; sample: boolean }) {
  const mine = jobs.filter((j) => j.claims.some((c) => c.skillId === skill.id));
  const category = mine[0]?.category;
  return (
    <article className="rx-surface border rx-line rx-radius p-container flex flex-col gap-default h-full">
      <div className={cn("flex items-center justify-between gap-default border-b pb-map-x2", category ? inkFor(category) : "rx-line")}>
        {category ? <Category name={category} /> : <span className="text-label rx-muted"># No job yet</span>}
        <Uses n={skill.uses} />
      </div>
      <div className="flex items-start gap-tight min-w-0">
        <SkillMark name={skill.name} />
        <div className="flex flex-col min-w-0">
          <h3 className="text-heading">
            <Link href={`/skills/${skill.id}`} className="rx-fg hover:underline underline-offset-4">
              {skill.name}
            </Link>
          </h3>
          <span className="text-caption rx-muted">by {skill.maker}</span>
        </div>
      </div>
      <p className="text-label font-normal rx-muted line-clamp-3">{skill.problem ?? (skill.purpose || skill.description)}</p>
      {mine.length > 0 ? (
        <ul className="flex flex-wrap gap-map-x1" aria-label="Jobs it claims">
          {mine.slice(0, MAX_JOBS).map((j) => {
            const best = j.result?.sides.find((s) => s.skillId === skill.id)?.verdict === "best";
            return (
              <li key={j.id}>
                <Badge tone={best ? "success" : "neutral"}>
                  {best ? <Check aria-label="Best for this job" /> : <Circle aria-hidden />}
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
      <div className="flex items-center justify-between gap-default mt-auto pt-default">
        <StateBadge state={skill.state} />
        <Button variant="ghost" disabled title={sample ? "Sample data: nothing to archive" : "Archiving changes files, which comes in a later version"}>
          Archive
        </Button>
      </div>
    </article>
  );
}
