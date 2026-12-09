import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader, Panel, Section } from "@/components/parts";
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
        actions={
          <Button variant="secondary" asChild>
            <Link href={`/skills/${d.skillId}/promises`}>See its promises</Link>
          </Button>
        }
      />
      <Section title="Checked before it counts">
        <ul className="flex flex-col gap-tight">
          {[d.proof.goodPass, d.proof.brokenFail, d.proof.twice].map((t) => (
            <li key={t} className="flex items-center gap-tight text-body">
              <CircleCheck className="size-[var(--size-icon)] rx-success" aria-hidden /> {t}
            </li>
          ))}
        </ul>
      </Section>
      {sc && (
        <Section title="What changes for you">
          <div className="grid gap-default md:grid-cols-2 rx-narrow">
            <Panel>
              <span className="text-caption rx-muted">You rate on {name}</span>
              <span className="text-title font-data">
                {sc.rated} → {sc.rated - 1}
              </span>
            </Panel>
            <Panel>
              <span className="text-caption rx-muted">Scripts test on {name}</span>
              <span className="text-title font-data">
                {sc.scriptTests} → {sc.scriptTests + 1}
              </span>
            </Panel>
          </div>
          <p className="text-caption rx-muted">Your old ratings stay as they were. The new test applies from the next run.</p>
        </Section>
      )}
    </>
  );
}
