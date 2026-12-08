import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleCheck, CircleDashed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader, Panel, Section, SkillMark } from "@/components/parts";
import { getSnapshot } from "@/lib/server";
import { ago, plural } from "@/lib/format";
import { findJob, findLoop, findSkill } from "@/src/core/data";

export const metadata: Metadata = { title: "Your turn to rate" };

export default async function RateList({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snap = await getSnapshot();
  const job = findJob(snap, id);
  const loop = findLoop(snap, id);
  if (!job || !loop) notFound();
  const left = loop.pairs.filter((p) => !p.done);
  const next = left[0];
  const name = (sid: string) => findSkill(snap, sid)?.name ?? sid;
  return (
    <>
      <PageHeader
        back={{ href: `/jobs/${id}`, label: job.title }}
        eyebrow={`Job · ${job.title} · ${loop.runs} runs finished ${ago(loop.ranAt)}`}
        title={left.length ? `Your turn: rate ${plural(left.length, "pair")} to finish the verdict` : "All rated. The verdict is final."}
        lead="The scripts are done. A few promises need a person. You'll see the skill's version next to the no-skill version of the same file, and mark what each one does."
        actions={
          next ? (
            <Button asChild>
              <Link href={`/jobs/${id}/rate/${next.id}`}>Start rating</Link>
            </Button>
          ) : (
            <Button asChild>
              <Link href={`/jobs/${id}/score`}>See the score</Link>
            </Button>
          )
        }
      />
      <Section title="Verdict so far">
        <div className="grid gap-default md:grid-cols-2">
          {loop.scores.map((sc) => (
            <Panel key={sc.skillId}>
              <div className="flex items-center gap-tight">
                <SkillMark name={name(sc.skillId)} size="small" />
                <span className="text-label">{name(sc.skillId)}</span>
              </div>
              <p className="text-body">
                {sc.withSkill.scriptPassed} of {sc.withSkill.scriptTotal} scripts pass · no skill: {sc.noSkill.scriptPassed} of{" "}
                {sc.noSkill.scriptTotal}
              </p>
              <p className="text-caption rx-muted">{sc.raters ? "Includes your rating" : "Waiting for your rating"}</p>
            </Panel>
          ))}
        </div>
      </Section>
      <Section title="Pairs to rate" note="About 2 minutes each. The verdict stays “scripts only” until you rate.">
        <ul className="flex flex-col">
          {loop.pairs.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-default border-b rx-line py-map-x2">
              <div className="flex items-center gap-tight">
                {p.done ? (
                  <CircleCheck className="size-[var(--size-icon)] rx-success" aria-label="Rated" />
                ) : (
                  <CircleDashed className="size-[var(--size-icon)] rx-muted" aria-label="Not rated" />
                )}
                <div className="flex flex-col">
                  <span className="text-data font-data">{p.file}</span>
                  <span className="text-caption rx-muted">{name(p.skillId)} vs no skill</span>
                </div>
              </div>
              <Button variant="ghost" asChild>
                <Link href={`/jobs/${id}/rate/${p.id}`}>{p.done ? "Change rating" : "Rate"}</Link>
              </Button>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
