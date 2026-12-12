import Link from "next/link";
import { Badge } from "@ds/badge";
import { Check, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SkillName, StateBadge } from "@/components/parts";
import { namedSource } from "@/components/jobs/JobCard";
import { plural } from "@/lib/format";
import type { Job, Skill } from "@/src/api/schema";
import type { HeldCount } from "@/src/core/anatomy-view";

const MAX_JOBS = 3;

/** One skill on the index: its source, name, what it does, the jobs it claims, one status, and Open skill. */
export function SkillCard({ skill, jobs, held }: { skill: Skill; jobs: Job[]; sample: boolean; held: HeldCount }) {
  const mine = jobs.filter((j) => j.claims.some((c) => c.skillId === skill.id));
  const source = namedSource(skill.origin?.label ?? (skill.maker !== "Unknown" ? skill.maker : undefined));
  return (
    <article className="relative rx-card p-container flex flex-col gap-default h-full rx-card-link">
      <div className="flex flex-col gap-map-x1 min-w-0">
        <div className="rx-card-top">
          <span className="rx-corner-float">
            <StateBadge state={skill.state} />
          </span>
          <p className="text-caption rx-muted pt-map-x1">
            {[source, skill.uses > 0 ? plural(skill.uses, "use") : null].filter(Boolean).join(" · ")}
          </p>
        </div>
        <h3 className="text-heading">
          <Link href={`/skills/${skill.id}`} className="rx-fg rx-stretched">
            <SkillName name={skill.name} />
          </Link>
        </h3>
        <p className="text-caption rx-muted line-clamp-2">{skill.problem ?? (skill.purpose || skill.description)}</p>
        <p className="text-caption rx-fg" data-held>
          {"notChecked" in held ? held.notChecked : `${held.held} of ${plural(held.total, "line")} held`}
        </p>
      </div>
      {mine.length > 0 ? (
        <ul className="flex flex-wrap gap-map-x1" aria-label="Jobs it claims">
          {mine.slice(0, MAX_JOBS).map((j) => {
            const best = j.result?.sides.find((s) => s.skillId === skill.id)?.verdict === "best";
            return (
              <li key={j.id}>
                {best ? (
                  <Badge tone="success">
                    <Check aria-label="Best for this job" />
                    {j.title}
                  </Badge>
                ) : (
                  <span className="rx-chip rx-info-bg rx-link text-caption font-semibold">{j.title}</span>
                )}
              </li>
            );
          })}
          {mine.length > MAX_JOBS && (
            <li>
              <span className="rx-chip text-caption rx-muted">{plural(mine.length - MAX_JOBS, "more job")}</span>
            </li>
          )}
        </ul>
      ) : (
        <p className="text-caption rx-muted">{skill.problem ? "Fix the front matter, then rescan." : "Names no job in its description, so there is nothing to test yet."}</p>
      )}
      <div className="relative flex items-center justify-end gap-tight mt-auto pt-map-x2">
        {mine.length > 0 ? (
          <Button variant="secondary" size="compact" className="rx-btn-sm" asChild>
            <Link href={`/test?job=${encodeURIComponent(mine[0].id)}`} title="Run one of this skill's jobs with it and without it, then compare">
              <FlaskConical aria-hidden /> Test
            </Link>
          </Button>
        ) : (
          <Button variant="secondary" size="compact" className="rx-btn-sm" disabled title="This skill names no job, so there is nothing to test">
            <FlaskConical aria-hidden /> Test
          </Button>
        )}
      </div>
    </article>
  );
}
