import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { Badge } from "@ds/badge";
import { Button } from "@/components/ui/button";
import { PageHeader, Section, Stat } from "@/components/parts";
import { getSnapshot } from "@/lib/server";
import { findJob, findLoop, findSkill } from "@/src/core/data";

export const metadata: Metadata = { title: "Test added" };

export default async function TestAdded({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ d?: string }> }) {
  const { id } = await params;
  const { d: did } = await searchParams;
  const snap = await getSnapshot();
  const job = findJob(snap, id);
  const d = findLoop(snap, id)?.disagreements.find((x) => x.id === did);
  if (!job || !d) notFound();
  const sc = findLoop(snap, id)?.scores.find((s) => s.skillId === d.skillId);
  const name = findSkill(snap, d.skillId)?.name ?? d.skillId;
  return (
    <>
      <PageHeader
        back={{ href: `/jobs/${id}/score`, label: "General score" }}
        eyebrow={`Job · ${job.title} · from your answer`}
        title={`New test: ${d.proposedTest.charAt(0).toLowerCase()}${d.proposedTest.slice(1)}`}
        lead={`You said “useful” includes “no error codes”. Rerunix turned that into a script test from its fixed set and checked it works before using it.`}
        art="test-added"
      />
      <Section title="Checked before it counts">
        <ul className="flex flex-col">
          {(
            [
              ["Passes correct messages", d.proof.goodPass],
              ["Catches broken ones", d.proof.brokenFail],
              ["Same answer twice", d.proof.twice],
            ] as const
          ).map(([tag, t]) => (
            <li key={tag} className="flex flex-wrap items-center gap-default border-t rx-line py-map-x2 text-body">
              <Badge tone="success">
                <Check aria-hidden /> {tag}
              </Badge>
              {t}
            </li>
          ))}
        </ul>
      </Section>
      {sc && (
        <Section title="What changes for you">
          <div className="grid gap-default md:grid-cols-2">
            <Stat label={`You rate on ${name}`} value={`${sc.rating.criteria} → ${sc.rating.criteria - 1}`} />
            <Stat label={`Scripts test on ${name}`} value={`${sc.script.tests} → ${sc.script.tests + 1}`} />
          </div>
          <p className="text-caption rx-muted">Your old ratings stay as they were. The new test applies from the next run.</p>
        </Section>
      )}
      <div className="flex flex-wrap items-center gap-default">
        <Button asChild>
          <Link href={`/jobs/${id}/run`}>Rerun this job with the new test</Link>
        </Button>
        <Button variant="ghost" asChild>
          <Link href={`/skills/${d.skillId}/promises`}>See its promises</Link>
        </Button>
      </div>
    </>
  );
}
