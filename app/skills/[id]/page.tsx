import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Circle } from "lucide-react";
import { Badge } from "@ds/badge";
import { Section, StateBadge } from "@/components/parts";
import { NotYet } from "@/components/common/NotYet";
import { getSnapshot } from "@/lib/server";
import { plural } from "@/lib/format";
import { findSkill, jobsForSkill } from "@/src/core/data";
import { OpenRatings } from "@/components/rating/OpenRatings";

export default async function SkillJobs({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const snap = await getSnapshot();
  const skill = findSkill(snap, id);
  if (!skill) notFound();
  const jobs = jobsForSkill(snap, id);
  if (skill.problem) {
    return (
      <NotYet
        title="Rerunix can't read this skill"
        art="problem"
        action={
          <Button asChild variant="secondary">
            <Link href={`/skills/${id}/source`}>Open SKILL.md</Link>
          </Button>
        }
      >
        {skill.problem} Fix it in {skill.path}, then rescan. Until then Claude
        may not load it either.
      </NotYet>
    );
  }
  if (jobs.length === 0) {
    return (
      <NotYet
        title="This skill names no job"
        art="problem"
        action={
          <Button asChild variant="secondary">
            <Link href={`/skills/${id}/source`}>Open SKILL.md</Link>
          </Button>
        }
      >
        Its description has no “Use for” or “Use when” phrases in quotes, so
        Rerunix can&apos;t tell which jobs it says it does. Add them to the
        front matter description, then rescan.
      </NotYet>
    );
  }
  const tested = jobs.some((j) =>
    j.result?.sides.some((s) => s.skillId === id),
  );
  const pairs = snap.ratingLoops.flatMap((l) =>
    l.pairs.filter((p) => p.skillId === id),
  );
  return (
    <>
      <OpenRatings snap={snap} pairs={pairs} jobId={jobs[0].id} />
      <Section
        title={`${plural(jobs.length, "job")} read from its description`}
        note={
          tested
            ? "Each job runs with this skill and without it. The same check scripts read both."
            : "This skill hasn't been tested yet. A test runs each job 3 times with the skill and 3 times without it, then the same check scripts read both."
        }
      >
        <ul className="flex flex-col">
          {jobs.map((j) => {
            const claim = j.claims.find((c) => c.skillId === id)!;
            const side = j.result?.sides.find((s) => s.skillId === id);
            const none = j.result?.sides.find((s) => s.skillId === null);
            const others = j.claims.length - 1;
            return (
              <li
                key={j.id}
                className="flex flex-wrap items-center justify-between gap-default border-t rx-line py-default"
              >
                <div className="flex flex-col gap-map-x1 min-w-0 flex-1">
                  <Link
                    href={`/jobs/${j.id}`}
                    className="text-heading rx-fg hover:underline underline-offset-4"
                  >
                    {j.title}
                  </Link>
                  <span className="text-caption rx-muted">
                    From SKILL.md: “{claim.quote}”
                    {others
                      ? ` · also claimed by ${plural(others, "other skill")}`
                      : ""}
                  </span>
                </div>
                <div className="flex items-center gap-default">
                  {side && none && (
                    <span className="text-data font-data">
                      {side.passed} of {side.total} vs {none.passed} without
                    </span>
                  )}
                  {side ? (
                    <StateBadge state={j.state} />
                  ) : (
                    <Badge tone="neutral">
                      <Circle aria-hidden /> Not tested
                    </Badge>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {!tested && (
          <div className="flex flex-wrap items-center gap-default">
            {snap.sample ? (
              <Button asChild>
                <Link href={`/jobs/${jobs[0].id}/run`}>
                  Test {plural(jobs.length, "job")}
                </Link>
              </Button>
            ) : (
              <Button disabled>Test {plural(jobs.length, "job")}</Button>
            )}
            <span className="text-caption rx-muted">
              {jobs.length * 6} runs · you approve before it starts
            </span>
          </div>
        )}
      </Section>
    </>
  );
}
