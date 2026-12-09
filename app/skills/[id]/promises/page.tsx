import { notFound } from "next/navigation";
import { Badge } from "@ds/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import { Section } from "@/components/parts";
import { NotYet } from "@/components/common/NotYet";
import { getSnapshot } from "@/lib/server";
import { findSkill } from "@/src/core/data";

export default async function Promises({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snap = await getSnapshot();
  if (!findSkill(snap, id)) notFound();
  const p = snap.promises.find((x) => x.skillId === id);
  if (!p) {
    return (
      <NotYet title="Promises not read yet">
        In Phase 2 Rerunix reads the Done When and Quality Bar lines of this SKILL.md. Each line that fits a fixed test kind becomes a
        script test; the rest become your rating list. Nobody writes a rubric, and no model writes a test.
        {snap.sample ? " In the sample, open pdes-ux-writing to see it." : ""}
      </NotYet>
    );
  }
  const scripts = p.items.filter((i) => i.by === "script");
  const rated = p.items.filter((i) => i.by === "rating");
  return (
    <>
      <Section
        title={`${scripts.length} of ${p.items.length} promises are tested by scripts. You rate the other ${rated.length}.`}
        note="Rerunix read the promises in this SKILL.md. Each one that fits a test kind became a script test. The rest became your rating list. No model writes a test or a verdict."
      >
        <h3 className="text-label">Scripts decide · {scripts.length} tests</h3>
        <p className="text-caption rx-muted">Each test passed a correct sample, failed a broken one, and gave the same answer twice.</p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Line in SKILL.md</TableHead>
              <TableHead>Test kind</TableHead>
              <TableHead>What the script checks</TableHead>
              <TableHead>Proof</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {scripts.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="text-body py-map-x2 align-top">
                  “{s.text}”<span className="block text-caption rx-muted">{s.section}</span>
                </TableCell>
                <TableCell className="py-map-x2 align-top">
                  <Badge tone="neutral">{s.kind}</Badge>
                </TableCell>
                <TableCell className="text-body py-map-x2 align-top">{s.checks}</TableCell>
                <TableCell className="text-caption py-map-x2 align-top">{s.proof}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
      <Section title={`You rate · ${rated.length} lines`} note="No script can judge these. They show on the rating screen, next to the shared question “Did this get the job done?”.">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Line in SKILL.md</TableHead>
              <TableHead>Why a script can&apos;t</TableHead>
              <TableHead>What you&apos;ll be asked</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rated.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="text-body py-map-x2 align-top">
                  “{s.text}”<span className="block text-caption rx-muted">{s.section}</span>
                </TableCell>
                <TableCell className="text-body py-map-x2 align-top">{s.whyNotScript}</TableCell>
                <TableCell className="text-body py-map-x2 align-top">“{s.question}”</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className="text-caption rx-muted font-data">
          Checks hash {p.checksHash} · frozen before any run · SKILL.md version {p.skillVersion}
        </p>
      </Section>
    </>
  );
}
