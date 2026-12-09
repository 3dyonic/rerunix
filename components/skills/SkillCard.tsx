import Link from "next/link";
import { Badge } from "@ds/badge";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SkillMark, StateBadge } from "@/components/parts";
import type { Job, Skill } from "@/src/api/schema";

export function SkillCard({ skill, jobs }: { skill: Skill; jobs: Job[] }) {
  const mine = jobs.filter((j) => j.claims.some((c) => c.skillId === skill.id));
  return (
    <article className="rx-surface border rx-line rx-radius p-container flex flex-col gap-default h-full">
      <div className="flex items-start justify-between gap-default">
        <div className="flex items-center gap-tight min-w-0">
          <SkillMark name={skill.name} />
          <div className="flex flex-col min-w-0">
            <h3 className="text-heading truncate">
              <Link href={`/skills/${skill.id}`} className="hover:underline underline-offset-4">
                {skill.name}
              </Link>
            </h3>
            <span className="text-caption rx-muted">by {skill.maker}</span>
          </div>
        </div>
        <p className="flex flex-col items-end shrink-0">
          <span className="text-title font-data">{skill.uses}</span>
          <span className="text-caption rx-muted">uses</span>
        </p>
      </div>
      <p className="text-body rx-muted line-clamp-3">{skill.problem ?? (skill.purpose || skill.description)}</p>
      {mine.length > 0 ? (
        <ul className="flex flex-wrap gap-map-x1" aria-label="Jobs it claims">
          {mine.map((j) => {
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
        </ul>
      ) : (
        <p className="text-caption rx-muted">{skill.problem ? "Fix the front matter, then rescan." : "Names no job in its description."}</p>
      )}
      <div className="flex items-center justify-between gap-default mt-auto">
        <StateBadge state={skill.state} />
        <Button variant="ghost" asChild>
          <Link href={`/skills/${skill.id}`}>Open skill</Link>
        </Button>
      </div>
    </article>
  );
}
