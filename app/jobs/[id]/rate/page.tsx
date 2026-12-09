import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleAlert, CircleCheck, CircleDashed } from "lucide-react";
import { Badge } from "@ds/badge";
import { Button } from "@/components/ui/button";
import { PageHeader, Section, SkillMark } from "@/components/parts";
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
          next ? undefined : (
            <Button asChild>
              <Link href={`/jobs/${id}/score`}>See the score</Link>
            </Button>
          )
        }
        art="after-run.png"
      />
      <Section
        title={
          <span className="flex items-center gap-tight">
            Verdict so far
            {left.length > 0 && (
              <Badge tone="warning">
                <CircleAlert aria-hidden /> Scripts only
              </Badge>
            )}
          </span>
        }
      >
        <ul className="flex flex-col">
          {loop.scores.map((sc) => (
            <li key={sc.skillId} className="grid gap-default md:grid-cols-4 items-center border-t rx-line py-map-x3">
              <span className="flex items-center gap-tight">
                <SkillMark name={name(sc.skillId)} size="small" />
                <span className="text-label">{name(sc.skillId)}</span>
              </span>
              <span className="text-body">
                {sc.withSkill.scriptPassed} of {sc.withSkill.scriptTotal} scripts pass
              </span>
              <span className="text-body rx-muted">
                no skill: {sc.noSkill.scriptPassed} of {sc.noSkill.scriptTotal}
              </span>
              <span className="text-caption rx-muted">{sc.raters ? "includes your rating" : "waiting for your rating"}</span>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Pairs to rate · about 2 minutes each">
        <ul className="flex flex-col">
          {loop.pairs.map((p) => (
            <li key={p.id} className="grid gap-default md:grid-cols-[1fr_1fr_auto] items-center border-t rx-line py-map-x2">
              <span className="flex items-center gap-tight">
                {p.done ? (
                  <CircleCheck className="size-[var(--size-icon)] rx-success" aria-label="Rated" />
                ) : (
                  <CircleDashed className="size-[var(--size-icon)] rx-muted" aria-label="Not rated" />
                )}
                <span className="text-data font-data">{p.file}</span>
              </span>
              <span className="text-body">{name(p.skillId)} vs no skill</span>
              <Button variant={p.id === next?.id ? "primary" : "secondary"} asChild>
                <Link href={`/jobs/${id}/rate/${p.id}`}>{p.done ? "Change rating" : p.id === next?.id ? "Rate now" : "Rate"}</Link>
              </Button>
            </li>
          ))}
        </ul>
      </Section>
      {left.length > 0 && (
        <div className="flex flex-wrap items-center gap-default">
          <Button variant="ghost" asChild>
            <Link href={`/jobs/${id}`}>Skip for now</Link>
          </Button>
          <span className="text-caption rx-muted">The verdict stays “scripts only” until you rate.</span>
        </div>
      )}
    </>
  );
}
