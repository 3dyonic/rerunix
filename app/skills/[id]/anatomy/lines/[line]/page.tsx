import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleCheck, CircleX } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import { Button } from "@/components/ui/button";
import { Panel, Section } from "@/components/parts";
import { MEANING } from "@/components/anatomy/parts";
import { getSnapshot } from "@/lib/server";
import { findSkill } from "@/src/core/data";

export default async function LineCheckPage({ params }: { params: Promise<{ id: string; line: string }> }) {
  const { id, line } = await params;
  const snap = await getSnapshot();
  const skill = findSkill(snap, id);
  const a = snap.anatomies.find((x) => x.skillId === id);
  const check = a?.lineChecks.find((c) => c.lineId === line);
  if (!skill || !a || !check) notFound();
  const focus = line === a.focusLine;
  const kept = (rs: { kept: boolean }[]) => rs.filter((r) => r.kept).length;
  const runs = a.runs;
  return (
    <>
      <Section
        title={
          focus
            ? `Line ${check.n}: kept in ${kept(runs.withSkill)} of ${runs.withSkill.length} runs with the skill. Only ${kept(runs.noSkill)} of ${runs.noSkill.length} without it.`
            : `Line ${check.n}: ${check.withSkill} with the skill, ${check.noSkill} without`
        }
        note={`Job “${runs.job}” · ${runs.withSkill.length} runs with ${skill.name}, ${runs.noSkill.length} with no skill · same model, same repo. “Kept” only says the output follows the line. The No skill column says whether the skill was the reason.`}
      >
        <p className="text-heading">“{check.text}”</p>
        {focus && (
          <div className="grid gap-default md:grid-cols-2">
            {[
              { title: `With ${skill.name}`, rs: runs.withSkill, rows: runs.sampleWith },
              { title: "No skill", rs: runs.noSkill, rows: runs.sampleWithout },
            ].map((side) => (
              <Panel key={side.title}>
                <h3 className="text-heading">{side.title}</h3>
                <ul className="flex flex-col gap-map-x1">
                  {side.rs.map((r) => (
                    <li key={r.run} className="flex items-center gap-tight text-body">
                      {r.kept ? (
                        <CircleCheck className="size-[var(--size-icon)] rx-success" aria-hidden />
                      ) : (
                        <CircleX className="size-[var(--size-icon)] rx-danger" aria-hidden />
                      )}
                      <span className="text-label">Run {r.run}</span>
                      <span className={r.kept ? "" : "rx-danger"}>{r.kept ? "Kept" : "Broken"}</span>
                      <span className="rx-muted">· {r.note}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-caption rx-muted">Button rows from run 2</p>
                <pre className="rx-sunken rx-radius-box p-default text-data font-data overflow-x-auto">
                  {side.rows.map((row) => `| ${row.join(" | ")} |`).join("\n")}
                </pre>
              </Panel>
            ))}
          </div>
        )}
      </Section>
      <Section title="The other checked lines, same runs">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Line</TableHead>
              <TableHead>What it asks</TableHead>
              <TableHead>With skill</TableHead>
              <TableHead>No skill</TableHead>
              <TableHead>What it means</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {a.lineChecks.map((c) => (
              <TableRow key={c.lineId}>
                <TableCell numeric>{c.n}</TableCell>
                <TableCell className="text-body py-map-x2">
                  <Link href={`/skills/${id}/anatomy/lines/${c.lineId}`} className="hover:underline underline-offset-4">
                    {c.text}
                  </Link>
                </TableCell>
                <TableCell numeric>{c.withSkill}</TableCell>
                <TableCell numeric>{c.noSkill}</TableCell>
                <TableCell className="text-body py-map-x2">{MEANING[c.meaning]}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className="text-caption rx-muted">
          Showing {a.lineChecks.length} of {a.ladder.words} words-only lines.
        </p>
      </Section>
      {focus && (
        <Panel>
          <h2 className="text-heading">Hold this line with a script?</h2>
          <p className="text-body rx-measure">
            Rerunix can add its Banned words test to the skill as a script, so Claude runs it in real use too, not only in Rerunix
            tests.
          </p>
          <Button asChild className="w-fit">
            <Link href={`/skills/${id}/anatomy/held`}>See the change</Link>
          </Button>
        </Panel>
      )}
    </>
  );
}
