import { notFound } from "next/navigation";
import { Badge } from "@ds/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import { Panel, Section } from "@/components/parts";
import { NotYet } from "@/components/common/NotYet";
import { getSnapshot } from "@/lib/server";
import { day, pct } from "@/lib/format";
import { findSkill } from "@/src/core/data";

const NEXT = {
  kept: { tone: "success", word: "Kept" },
  rewritten: { tone: "warning", word: "Rewritten" },
  reverted: { tone: "warning", word: "Reverted" },
  unknown: { tone: "neutral", word: "Not committed yet" },
} as const;

export default async function RealUsePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snap = await getSnapshot();
  if (!findSkill(snap, id)) notFound();
  const u = snap.realUse.find((x) => x.skillId === id);
  if (!u) {
    return (
      <NotYet title="No real use seen yet">
        In Phase 2 Rerunix reads your own Claude Code sessions on this machine and shows each time this skill was loaded, which of
        its lines Claude followed and what git did with the result. Nothing leaves your machine.
      </NotYet>
    );
  }
  return (
    <>
      <Section
        title={u.title}
        art="real-use.webp"
        note="Every time Claude uses this skill in your repo, Rerunix logs it and runs the same script tests on what Claude wrote. Logged in .rerunix/ on your machine. Nothing leaves it."
      >
        <div className="grid gap-default md:grid-cols-2">
          <Panel>
            <span className="text-label">Test runs</span>
            <span className="text-title font-data">
              {pct(u.testScore.withSkill)} vs {pct(u.testScore.noSkill)}
            </span>
            <span className="text-caption rx-muted">{u.testScore.note}</span>
            <Badge tone="success" className="w-fit">
              Proven
            </Badge>
          </Panel>
          <Panel>
            <span className="text-label">Real use</span>
            <span className="text-title font-data">
              {pct(u.useScore.withSkill)} vs {pct(u.useScore.noSkill)}
            </span>
            <span className="text-caption rx-muted">
              Promises kept, with vs without, across your everyday work. {u.useScore.usesWith} uses with the skill, {u.useScore.usesWithout}{" "}
              without.
            </span>
            <Badge tone="neutral" className="w-fit">
              Observed, not proven
            </Badge>
          </Panel>
        </div>
        <p className="text-caption rx-muted">People pick skills for different tasks, so real use can&apos;t prove cause. Test runs can.</p>
      </Section>
      <Section title="Recent uses" note="“What happened next” comes from git: kept, rewritten or reverted in later commits.">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>What you asked</TableHead>
              <TableHead>Promises kept</TableHead>
              <TableHead>What happened next</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {u.uses.map((x) => (
              <TableRow key={x.id}>
                <TableCell className="text-data font-data">{day(x.at, u.timeZone)}</TableCell>
                <TableCell className="text-body">“{x.asked}”</TableCell>
                <TableCell numeric>
                  {x.kept} of {x.total}
                </TableCell>
                <TableCell>
                  <Badge tone={NEXT[x.next].tone}>{NEXT[x.next].word}</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
      {snap.liveEvents.length > 0 && (
        <Section title="Seen in the last hour">
          <ul className="flex flex-col gap-map-x1">
            {snap.liveEvents.map((e) => (
              <li key={e} className="text-data font-data rx-muted">
                {e}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
