import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/parts";
import { RunFlow } from "@/components/jobs/RunFlow";
import { getSnapshot } from "@/lib/server";
import { plural } from "@/lib/format";
import { findJob, findSkill, PHASE_2 } from "@/src/core/data";

export const metadata: Metadata = { title: "Run a job" };

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snap = await getSnapshot();
  const job = findJob(snap, id);
  if (!job) notFound();
  const back = { href: `/jobs/${job.id}`, label: job.title };
  const est = job.estimate;
  if (!snap.sample || !est) {
    return (
      <PageHeader
        back={back}
        title="This job can't run yet"
        lead={!snap.sample ? PHASE_2 : "No checks fit this job yet, so a run would have nothing to judge it by."}
        actions={
          <Button variant="secondary" asChild>
            <Link href={back.href}>Back to job</Link>
          </Button>
        }
      />
    );
  }
  const names = est.perSide.map((p) => ({ ...p, name: p.skillId ? (findSkill(snap, p.skillId)?.name ?? p.skillId) : "Without a skill" }));
  return (
    <>
      <PageHeader
        back={back}
        eyebrow={`${job.title} · claimed by ${plural(job.claims.length, "skill")}`}
        title={`Run this job ${est.runs} times?`}
        lead={`Each skill, and the model with no skill, runs ${est.runsPerSide} times on the same input. Then the ${plural(job.checks.length, "check")} read every output. Nothing changes in your repo.`}
      />
      <RunFlow jobId={job.id} estimate={est} sides={names} hasResult={job.result !== null} needsRating={job.pendingRatings > 0} />
    </>
  );
}
