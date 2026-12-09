import Link from "next/link";
import { notFound } from "next/navigation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/parts";
import { NotYet } from "@/components/common/NotYet";
import { HELD } from "@/components/anatomy/parts";
import { Badge } from "@ds/badge";
import { getSnapshot } from "@/lib/server";
import { findSkill } from "@/src/core/data";
import { anatomyFor } from "@/src/core/anatomy-view";
import type { HeldBy } from "@/src/api/schema";

const ORDER: HeldBy[] = ["script", "tool", "template", "words"];

export default async function AnatomyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snap = await getSnapshot();
  if (!findSkill(snap, id)) notFound();
  const a = anatomyFor(snap, id);
  if (!a) {
    return (
      <NotYet title="Anatomy not read yet">
        Rerunix could not read the SKILL.md of this skill line by line. The anatomy asks two things of every line: what does it tell Claude
        to do, and what makes it happen: a script, a tool, a template, or words only.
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
        <ul className="flex flex-col">
          {ORDER.map((h) => {
            const n = a.ladder[h] ?? 0;
            const all = ORDER.reduce((t, x) => t + (a.ladder[x] ?? 0), 0) || 1;
            return (
              <li key={h} className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_4ch] items-center gap-group border-t rx-line py-map-x3">
                <span className="flex flex-col gap-map-x1">
                  <span className="text-label">{HELD[h].word}</span>
                  <span className="text-body rx-muted">{HELD[h].means}</span>
                </span>
                <span className="h-map-x2 rx-sunken rx-radius-control overflow-hidden" role="presentation">
                  <span className="block h-full rx-bar" style={{ width: `${(n / all) * 100}%` }} />
                </span>
                <span className="text-title text-right">{n}</span>
              </li>
            );
          })}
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
                <TableCell className="text-body">{p.lines}</TableCell>
                <TableCell className="text-body py-map-x2">{p.tells}</TableCell>
                <TableCell>
                  <Badge tone="neutral">{p.heldBy}</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
    </>
  );
}
