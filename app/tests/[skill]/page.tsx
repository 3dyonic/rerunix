import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleCheck, CircleX } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import { PageHeader, Section, Stat } from "@/components/parts";
import { NotYet } from "@/components/common/NotYet";
import { getSnapshot } from "@/lib/server";
import { pct } from "@/lib/format";
import { findJob, findSkill } from "@/src/core/data";

export const metadata: Metadata = { title: "Test runs" };

function Runs({ rs, label }: { rs: boolean[]; label: string }) {
  return (
    <span className="inline-flex gap-map-x1" aria-label={`${label}: ${rs.filter(Boolean).length} of ${rs.length} runs pass`}>
      {rs.map((ok, i) =>
        ok ? (
          <CircleCheck key={i} className="size-[var(--size-icon)] rx-success" aria-hidden />
        ) : (
          <CircleX key={i} className="size-[var(--size-icon)] rx-danger" aria-hidden />
        ),
      )}
    </span>
  );
}

export default async function SkillTests({ params }: { params: Promise<{ skill: string }> }) {
  const { skill: id } = await params;
  const snap = await getSnapshot();
  const skill = findSkill(snap, id);
  const t = snap.testRuns.find((x) => x.skillId === id);
  if (!skill || !t) notFound();
  return (
    <>
      <PageHeader back={{ href: "/tests", label: "All test runs" }} eyebrow={`Test runs · ${skill.name}`} title={t.state === "not-run" ? `${skill.name} hasn't been tested` : `${skill.name}: four proofs`} />
      {t.state === "not-run" ? (
        <NotYet title="No runs yet">No checks fit this skill&apos;s jobs yet, so there is nothing to run.</NotYet>
      ) : (
        <>
          <div className="grid gap-group rx-stats">
            <Stat value={`${pct(t.benefit.withSkill)} vs ${pct(t.benefit.noSkill)}`} label="Benefit" note="with vs without" />
            <Stat value={`${t.clearUse.loaded} of ${t.clearUse.of}`} label="Clear use" note="loaded when the job asked for it" />
            <Stat value={`${t.consistency.agree} of ${t.consistency.of}`} label="Consistency" note="tasks where all runs agree" />
            <Stat value={String(t.cleanOutput.invented)} label="Clean output" note="claims with no source" />
          </div>
          <Section title="Tasks" note="Each task runs 3 times with the skill and 3 times without. A tick means every check script passed on that run.">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Job and input</TableHead>
                  <TableHead>With the skill</TableHead>
                  <TableHead>No skill</TableHead>
                  <TableHead>Loaded</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {t.tasks.map((task) => (
                  <TableRow key={task.id}>
                    <TableCell className="py-map-x2">
                      <Link href={`/jobs/${task.jobId}`} className="text-label hover:underline underline-offset-4">
                        {findJob(snap, task.jobId)?.title ?? task.jobId}
                      </Link>
                      <span className="block text-data font-data rx-muted">{task.input}</span>
                      {task.invented.map((x) => (
                        <span key={x.text} className="block text-caption rx-danger">
                          Invented: {x.text}. {x.why}
                        </span>
                      ))}
                    </TableCell>
                    <TableCell>
                      <Runs rs={task.withSkill} label="With the skill" />
                    </TableCell>
                    <TableCell>
                      <Runs rs={task.noSkill} label="No skill" />
                    </TableCell>
                    <TableCell numeric>
                      {task.triggered.yes} of {task.triggered.of}
                      {task.triggered.nearMissLoaded > 0 && <span className="block text-caption rx-muted">{task.triggered.nearMissLoaded} near miss loaded it too</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Section>
        </>
      )}
    </>
  );
}
