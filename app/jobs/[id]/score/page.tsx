import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@ds/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ds/table";
import { Button } from "@/components/ui/button";
import { CircleAlert, Minus } from "lucide-react";
import { PageHeader, Section } from "@/components/parts";
import { AcceptTest } from "@/components/rating/AcceptTest";
import { k } from "@/components/jobs/parts";
import { getSnapshot } from "@/lib/server";
import { plural, pct } from "@/lib/format";
import { findJob, findLoop, findSkill, ratingRate, scriptRate } from "@/src/core/data";
import type { ScriptBand, RatingBand } from "@/src/api/schema";

export const metadata: Metadata = { title: "General score" };

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function MiniBar({ name, value, quiet }: { name: string; value: number; quiet?: boolean }) {
  return (
    <div className="grid grid-cols-[4ch_1fr] items-center gap-default">
      <span className="text-caption">{name}</span>
      <div className="h-map-x1 rx-sunken rx-radius-control overflow-hidden" role="presentation">
        <div
          className={quiet ? "h-full rx-bar" : "h-full rx-info-solid"}
          style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }}
        />
      </div>
    </div>
  );
}

function ScriptCol({ label, side }: { label: string; side: ScriptBand["withSkill"] }) {
  return (
    <div className="flex flex-col gap-map-x1">
      <span className="text-caption rx-muted">{label}</span>
      <span className="text-title">{pct(scriptRate(side))}</span>
      <span className="text-data font-data rx-muted">
        {fmt(side.passed)} ÷ {side.total || "0"}
      </span>
      {side.total > 0 ? <MiniBar name="Scripts" value={scriptRate(side)} /> : <span className="text-caption rx-muted">Scripts: none yet</span>}
    </div>
  );
}

function RatingCol({ label, side }: { label: string; side: RatingBand["withSkill"] }) {
  return (
    <div className="flex flex-col gap-map-x1">
      <span className="text-caption rx-muted">{label}</span>
      <span className="text-title">{pct(ratingRate(side))}</span>
      <span className="text-data font-data rx-muted">
        {fmt(side.points)} ÷ {side.total ? fmt(side.total) : "0"}
      </span>
      <MiniBar name="You" value={ratingRate(side)} quiet />
    </div>
  );
}

const STATUS: Record<"scripts-only" | "rated", { tone: "success" | "neutral"; word: string }> = {
  "scripts-only": { tone: "neutral", word: "Waiting for your rating" },
  rated: { tone: "success", word: "You have rated a pair" },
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
  const raters = Math.max(0, ...loop.scores.map((x) => x.rating.raters));
  const scripted = loop.scores.some((x) => x.script.tests > 0);
  const recorded = loop.pairs.some((p) => p.run);
  const runs = (side: "with" | "none") =>
    scripted && !recorded ? (side === "with" ? " · worst of 3 runs" : " · best of 3 runs") : " · one run";

  return (
    <>
      <PageHeader
        back={{ href: `/jobs/${id}`, label: job.title }}
        eyebrow={`Job · ${job.title} · ${loop.runs} runs · ${loop.pairs.length - left} of ${loop.pairs.length} pairs rated`}
        title={allRated ? loop.title : scripted ? "Scripts so far" : "Waiting for your rating"}
        lead={
          allRated
            ? loop.summary
            : scripted
              ? `Rate the ${left} remaining pair${left === 1 ? "" : "s"}. Script checks and your stars stay on separate bands.`
              : `Rate the ${left} remaining pair${left === 1 ? "" : "s"}. No script reads these outputs yet.`
        }
        art={allRated ? "results" : "after-run"}
        actions={
          !allRated && (
            <Button asChild>
              <Link href={`/jobs/${id}#rate`}>Rate the rest</Link>
            </Button>
          )
        }
      />
      <Section
        title="Each skill vs no skill"
        note={<span className="text-caption">Script checks and your ratings are shown apart. No blended helps / no-benefit verdict yet.</span>}
      >
        <ul className="flex flex-col">
          {loop.scores.map((sc) => {
            const v = STATUS[sc.status];
            return (
              <li key={sc.skillId} className="grid gap-group lg:grid-cols-[1.2fr_1fr_1fr_1fr_1fr] border-t rx-line py-default">
                <div className="flex flex-col gap-tight items-start">
                  <span className="text-heading">{name(sc.skillId)}</span>
                  <span className="text-caption rx-muted">
                    {plural(sc.promises, "promise")} · {sc.script.tests} tested by scripts · {sc.rating.criteria} rated by you
                  </span>
                  {sc.script.noSignal?.length ? (
                    <span className="text-caption rx-muted">
                      {plural(sc.script.noSignal.length, "script check")} left out: no side has broken them in any pair yet.
                    </span>
                  ) : null}
                  <Badge tone={v.tone}>
                    <Minus aria-hidden /> {v.word}
                  </Badge>
                </div>
                <ScriptCol label={`With the skill${runs("with")}`} side={sc.script.withSkill} />
                <ScriptCol label={`No skill${runs("none")}`} side={sc.script.noSkill} />
                <RatingCol label="Your rating · with skill" side={sc.rating.withSkill} />
                <RatingCol label="Your rating · no skill" side={sc.rating.noSkill} />
                {sc.tokens.withSkill + sc.tokens.noSkill > 0 ? (
                  <div className="lg:col-span-5 flex flex-col gap-map-x1">
                    <span className="text-caption rx-muted">Tokens per run</span>
                    <span className="text-data font-data">
                      {k(sc.tokens.withSkill)} vs {k(sc.tokens.noSkill).replace("about ", "")}
                    </span>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Section>
      {loop.disagreements
        .filter((d) => loop.pairs.some((p) => p.skillId === d.skillId && p.done))
        .map((d) => (
          <section key={d.id} className="rx-warning-bg rx-radius p-container flex flex-col gap-tight">
            <p className="text-label flex items-center gap-tight">
              <CircleAlert className="size-[var(--size-icon)]" aria-hidden /> You and the scripts disagree
            </p>
            <p className="text-body">{d.text}</p>
            {d.accepted ? (
              <Link href={`/jobs/${id}/test-added?d=${d.id}`} className="text-label rx-link underline underline-offset-4">
                Test added: {d.proposedTest}
              </Link>
            ) : (
              <div className="flex flex-wrap items-center gap-default">
                <AcceptTest jobId={id} disagreementId={d.id} disabled={!snap.sample} />
                <span className="text-caption">Proposed: “{d.proposedTest}”</span>
              </div>
            )}
          </section>
        ))}
      <p className="flex flex-wrap items-center gap-tight text-caption rx-muted">
        <Badge tone="neutral">
          {raters === 0 ? "No raters yet" : raters < 3 ? `${raters} rater · low confidence` : `${raters} raters`}
        </Badge>
        Scripts and your stars never mix into one score on this screen.
      </p>
      {scripted && (
        <Section title="Scripts only (before your rating)">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Skill</TableHead>
                <TableHead>With skill</TableHead>
                <TableHead>No skill</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loop.scores.map((sc) => (
                <TableRow key={sc.skillId}>
                  <TableCell className="text-label">{name(sc.skillId)}</TableCell>
                  <TableCell numeric>{pct(sc.script.scriptsOnly.withSkill)}</TableCell>
                  <TableCell numeric>{pct(sc.script.scriptsOnly.noSkill)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      )}
    </>
  );
}