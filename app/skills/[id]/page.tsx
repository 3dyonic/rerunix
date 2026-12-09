import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Quote, Section, StateBadge } from "@/components/parts";
import { NotYet } from "@/components/common/NotYet";
import { getSnapshot } from "@/lib/server";
import { plural } from "@/lib/format";
import { findSkill, jobsForSkill } from "@/src/core/data";

export default async function SkillJobs({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snap = await getSnapshot();
  const skill = findSkill(snap, id);
  if (!skill) notFound();
  const jobs = jobsForSkill(snap, id);
  if (skill.problem) {
    return (
      <NotYet title="Rerunix can't read this skill">
        {skill.problem} Fix it in {skill.path}, then rescan. Until then Claude may not load it either.
      </NotYet>
    );
  }
  if (jobs.length === 0) {
    return (
      <NotYet title="This skill names no job">
        Its description has no “Use for” or “Use when” phrases in quotes, so Rerunix can&apos;t tell which jobs it says it does.
        Add them to the front matter description, then rescan.
      </NotYet>
    );
  }
  const tested = jobs.some((j) => j.result?.sides.some((s) => s.skillId === id));
  return (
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
            <li key={j.id} className="flex flex-wrap items-center justify-between gap-default border-b rx-line py-default">
              <div className="flex flex-col gap-tight min-w-0 flex-1">
                <Link href={`/jobs/${j.id}`} className="text-heading hover:underline underline-offset-4">
                  {j.title}
                </Link>
                <Quote from={`From SKILL.md${others ? ` · also claimed by ${plural(others, "other skill")}` : ""}`}>{claim.quote}</Quote>
              </div>
              <div className="flex items-center gap-default">
                {side && none && (
                  <span className="text-data font-data">
                    {side.passed} of {side.total} vs {none.passed} without
                  </span>
                )}
                <StateBadge state={j.state} />
                <Button variant="ghost" asChild>
                  <Link href={`/jobs/${j.id}`}>Open job</Link>
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
