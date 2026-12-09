import Link from "next/link";
import { notFound } from "next/navigation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/parts";
import { NotYet } from "@/components/common/NotYet";
import { HELD } from "@/components/anatomy/parts";
import { getSnapshot } from "@/lib/server";
import { findSkill } from "@/src/core/data";
import type { HeldBy } from "@/src/api/schema";

const ORDER: HeldBy[] = ["script", "tool", "template", "words"];

export default async function AnatomyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snap = await getSnapshot();
  if (!findSkill(snap, id)) notFound();
  const a = snap.anatomies.find((x) => x.skillId === id);
  if (!a) {
    return (
      <NotYet title="Anatomy not read yet">
        The anatomy reader arrives in Phase 2. It reads every line of SKILL.md and asks two things: what does it tell Claude to do,
        and what makes it happen: a script, a tool, a template, or words only.
        {snap.sample ? " In the sample, open pdes-ux-writing to see one." : ""}
      </NotYet>
    );
  }
  const base = `/skills/${id}/anatomy`;
  return (
    <>
      <Section title={a.headline} note={a.summary}>
        <div className="flex flex-wrap gap-default">
          <Button asChild>
            <Link href={`${base}/lines`}>Read each line</Link>
          </Button>
          <Button variant="secondary" asChild>
            <Link href={`${base}/lines/${a.focusLine}`}>Check this line</Link>
          </Button>
        </div>
      </Section>
      <Section title="What holds each line" note="Strongest at the top. A script fails on its own when the line is broken. Words only means Claude may follow the line or skip it.">
        <ul className="flex flex-col rx-narrow">
          {ORDER.map((h) => (
            <li key={h} className="grid rx-ladder items-center gap-default border-b rx-line py-map-x2">
              <span className="text-label">{HELD[h].word}</span>
              <span className="text-body rx-muted">{HELD[h].means}</span>
              <span className="text-title font-data text-right">{a.ladder[h] ?? 0}</span>
            </li>
          ))}
        </ul>
        <p className="text-caption rx-muted rx-measure">{a.comparison}</p>
      </Section>
      <Section title="What the file is made of" note={a.notInstructions}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Part</TableHead>
              <TableHead>Lines</TableHead>
              <TableHead>What it tells Claude</TableHead>
              <TableHead>Held by</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {a.parts.map((p) => (
              <TableRow key={p.part}>
                <TableCell className="text-label">{p.part}</TableCell>
                <TableCell numeric>{p.lines}</TableCell>
                <TableCell className="text-body py-map-x2">{p.tells}</TableCell>
                <TableCell className="text-label">{p.heldBy}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
    </>
  );
}
