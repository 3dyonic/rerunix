import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@ds/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import { Button } from "@/components/ui/button";
import { Bar, PageHeader, Panel, Section, SkillMark } from "@/components/parts";
import { AcceptTest } from "@/components/rating/AcceptTest";
import { k } from "@/components/jobs/parts";
import { getSnapshot } from "@/lib/server";
import { pct } from "@/lib/format";
import { findJob, findLoop, findSkill, generalScore } from "@/src/core/data";
import type { GeneralScore, ScorePart } from "@/src/api/schema";

export const metadata: Metadata = { title: "General score" };

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function SideRow({ label, part }: { label: string; part: ScorePart }) {
  const total = part.scriptTotal + part.humanTotal;
  return (
    <div className="flex flex-col gap-tight">
      <div className="flex flex-wrap items-baseline justify-between gap-default">
        <span className="text-label">{label}</span>
        <span className="flex items-baseline gap-tight">
          <span className="text-title font-data">{pct(generalScore(part))}</span>
          <span className="text-data font-data rx-muted">
            ({fmt(part.scriptPassed)} + {fmt(part.humanPoints)}) ÷ {total}
          </span>
        </span>
      </div>
      <Bar value={part.scriptPassed / part.scriptTotal} label={`Scripts ${fmt(part.scriptPassed)}/${part.scriptTotal}`} />
      <Bar quiet value={part.humanTotal ? part.humanPoints / part.humanTotal : 0} label={`You ${fmt(part.humanPoints)}/${part.humanTotal}`} />
    </div>
  );
}

const VERDICT: Record<GeneralScore["verdict"], { tone: "success" | "neutral"; word: string }> = {
  helps: { tone: "success", word: "Helps" },
  "no-benefit": { tone: "neutral", word: "No benefit shown" },
  "scripts-only": { tone: "neutral", word: "Scripts only, waiting for your rating" },
};

export default async function ScorePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snap = await getSnapshot();
  const job = findJob(snap, id);
  const loop = findLoop(snap, id);
  if (!job || !loop) notFound();
  const name = (sid: string) => findSkill(snap, sid)?.name ?? sid;
  const left = loop.pairs.filter((p) => !p.done).length;
  const allRated = left === 0;
  return (
    <>
      <PageHeader
        back={{ href: `/jobs/${id}`, label: job.title }}
        eyebrow={`Job · ${job.title} · ${loop.runs} runs · ${loop.pairs.length - left} of ${loop.pairs.length} pairs rated`}
        title={allRated ? loop.title : "Verdict so far: scripts only"}
        lead={
          allRated
            ? loop.summary
            : `Rate the ${left} remaining pair${left === 1 ? "" : "s"} and your marks join the score. Until then each skill is judged by its scripts.`
        }
        actions={
          !allRated && (
            <Button asChild>
              <Link href={`/jobs/${id}/rate`}>Rate the rest</Link>
            </Button>
          )
        }
      />
      <Section
        title="Each skill vs no skill · general score"
        note="General score = (script tests passed + your points) ÷ (script tests + your criteria). Each part weighs as many promises as it covers. Tokens are shown and never break a tie."
      >
        <div className="grid gap-default lg:grid-cols-2">
          {loop.scores.map((sc) => {
            const v = VERDICT[sc.verdict];
            const d = loop.disagreements.find((x) => x.skillId === sc.skillId);
            const rated = loop.pairs.some((p) => p.skillId === sc.skillId && p.done);
            return (
              <Panel key={sc.skillId}>
                <div className="flex items-start justify-between gap-default">
                  <div className="flex items-center gap-tight">
                    <SkillMark name={name(sc.skillId)} />
                    <div className="flex flex-col">
                      <span className="text-heading">{name(sc.skillId)}</span>
                      <span className="text-caption rx-muted">
                        {sc.promises} promises · {sc.scriptTests} tested by scripts · {sc.rated} rated by you
                      </span>
                    </div>
                  </div>
                  <Badge tone={v.tone}>{v.word}</Badge>
                </div>
                <SideRow label="With the skill" part={sc.withSkill} />
                <SideRow label="No skill" part={sc.noSkill} />
                <p className="text-caption rx-muted">
                  Tokens per run: {k(sc.tokens.withSkill)} vs {k(sc.tokens.noSkill)} · {sc.raters === 0 ? "no raters yet" : sc.raters < 3 ? `${sc.raters} rater, low confidence` : `${sc.raters} raters`}
                </p>
                {d && rated && (
                  <div className="rx-sunken rx-radius p-container flex flex-col gap-tight">
                    <p className="text-label">You and a script disagree</p>
                    <p className="text-body">{d.text}</p>
                    {d.accepted ? (
                      <Link href={`/jobs/${id}/test-added?d=${d.id}`} className="text-label rx-link underline underline-offset-4">
                        Test added: {d.proposedTest}
                      </Link>
                    ) : (
                      <div className="flex flex-wrap items-center gap-default">
                        <AcceptTest jobId={id} disagreementId={d.id} disabled={!snap.sample} />
                        <span className="text-caption rx-muted">Proposed: “{d.proposedTest}”</span>
                      </div>
                    )}
                  </div>
                )}
              </Panel>
            );
          })}
        </div>
      </Section>
      <Section title="Before and after your rating">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Skill</TableHead>
              <TableHead>Scripts only</TableHead>
              <TableHead>With your rating</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loop.scores.map((sc) => (
              <TableRow key={sc.skillId}>
                <TableCell className="text-label">{name(sc.skillId)}</TableCell>
                <TableCell numeric>
                  {pct(sc.scriptsOnly.withSkill)} vs {pct(sc.scriptsOnly.noSkill)}
                </TableCell>
                <TableCell numeric>
                  {sc.raters ? `${pct(generalScore(sc.withSkill))} vs ${pct(generalScore(sc.noSkill))}` : "Not rated yet"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className="text-caption rx-muted">
          Helps = the run with the skill beats the run without it on the general score. When a script and your rating test the same promise, the script wins.
        </p>
      </Section>
    </>
  );
}
