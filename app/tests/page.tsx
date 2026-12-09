import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@ds/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import { PageHeader, Section, SkillMark } from "@/components/parts";
import { NotYet } from "@/components/common/NotYet";
import { getSnapshot } from "@/lib/server";
import { ago, pct } from "@/lib/format";
import { findSkill, PHASE_2 } from "@/src/core/data";

export const metadata: Metadata = { title: "Test runs" };

export default async function TestRuns() {
  const snap = await getSnapshot();
  const head = (
    <PageHeader
      title="Test runs"
      lead="Four proofs per skill: benefit against no skill, clear use, consistency across runs, and clean output with nothing invented. Scripts decide each one."
    />
  );
  if (snap.testRuns.length === 0) return <>{head}<NotYet title="No test runs yet">{PHASE_2}</NotYet></>;
  return (
    <>
      {head}
      <Section title="One row per skill" note="Open a skill to see each task and its runs.">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Skill</TableHead>
              <TableHead>Benefit</TableHead>
              <TableHead>Clear use</TableHead>
              <TableHead>Consistency</TableHead>
              <TableHead>Clean output</TableHead>
              <TableHead>Promises checked</TableHead>
              <TableHead>Last run</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {snap.testRuns.map((t) => {
              const name = findSkill(snap, t.skillId)?.name ?? t.skillId;
              return (
                <TableRow key={t.skillId}>
                  <TableCell>
                    <Link href={`/tests/${t.skillId}`} className="flex items-center gap-tight text-label hover:underline underline-offset-4">
                      <SkillMark name={name} size="small" /> {name}
                    </Link>
                  </TableCell>
                  {t.state === "not-run" ? (
                    <TableCell colSpan={4} className="text-body rx-muted">
                      Not run yet
                    </TableCell>
                  ) : (
                    <>
                      <TableCell numeric className="whitespace-nowrap">
                        {pct(t.benefit.withSkill)} vs {pct(t.benefit.noSkill)}
                      </TableCell>
                      <TableCell numeric className="whitespace-nowrap">
                        loaded {t.clearUse.loaded} of {t.clearUse.of}
                      </TableCell>
                      <TableCell numeric className="whitespace-nowrap">
                        {t.consistency.agree} of {t.consistency.of} agree
                      </TableCell>
                      <TableCell>
                        {t.cleanOutput.invented === 0 ? (
                          <Badge tone="success">Nothing invented</Badge>
                        ) : (
                          <Badge tone="warning">{t.cleanOutput.invented} invented</Badge>
                        )}
                      </TableCell>
                    </>
                  )}
                  <TableCell numeric className="whitespace-nowrap">
                    {t.coverage.checked} of {t.coverage.of}
                  </TableCell>
                  <TableCell className="text-caption">{t.state === "running" ? <Badge tone="neutral">{t.progress ?? "Running"}</Badge> : ago(t.lastRun)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <p className="text-caption rx-muted">Benefit: general score with the skill vs without, same tasks, same model, 3 runs per side. A difference of zero or less reads “no benefit shown”.</p>
      </Section>
    </>
  );
}
