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
import { CircleAlert, Check, Minus } from "lucide-react";
import { PageHeader, Section } from "@/components/parts";
import { AcceptTest } from "@/components/rating/AcceptTest";
import { k } from "@/components/jobs/parts";
import { getSnapshot } from "@/lib/server";
import { plural, pct } from "@/lib/format";
import { findJob, findLoop, findSkill, generalScore } from "@/src/core/data";
import type { GeneralScore, ScorePart } from "@/src/api/schema";

export const metadata: Metadata = { title: "General score" };

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** One side of the score: caption, the big percent, the sum behind it, Scripts and You bars. */
function SideCol({ label, part }: { label: string; part: ScorePart }) {
  const total = part.scriptTotal + part.humanTotal;
  return (
    <div className="flex flex-col gap-map-x1">
      <span className="text-caption rx-muted">{label}</span>
      <span className="text-title">{pct(generalScore(part))}</span>
      <span className="text-data font-data rx-muted">
        ({fmt(part.scriptPassed)} + {fmt(part.humanPoints)}) ÷ {total}
      </span>
      {part.scriptTotal > 0 ? (
        <MiniBar name="Scripts" value={part.scriptPassed / part.scriptTotal} />
      ) : (
        <span className="text-caption rx-muted">Scripts: none yet</span>
      )}
      <MiniBar
        name="You"
        value={part.humanTotal ? part.humanPoints / part.humanTotal : 0}
        quiet
      />
    </div>
  );
}

function MiniBar({
  name,
  value,
  quiet,
}: {
  name: string;
  value: number;
  quiet?: boolean;
}) {
  return (
    <div className="grid grid-cols-[4ch_1fr] items-center gap-default">
      <span className="text-caption">{name}</span>
      <div
        className="h-map-x1 rx-sunken rx-radius-control overflow-hidden"
        role="presentation"
      >
        <div
          className={quiet ? "h-full rx-bar" : "h-full rx-info-solid"}
          style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }}
        />
      </div>
    </div>
  );
}

const VERDICT: Record<
  GeneralScore["verdict"],
  { tone: "success" | "neutral"; word: string }
> = {
  helps: { tone: "success", word: "Helps" },
  "no-benefit": { tone: "neutral", word: "No benefit shown" },
  "scripts-only": { tone: "neutral", word: "Waiting for your rating" },
};

export default async function ScorePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const snap = await getSnapshot();
  const job = findJob(snap, id);
  const loop = findLoop(snap, id);
  if (!job || !loop) notFound();
  const name = (sid: string) => findSkill(snap, sid)?.name ?? sid;
  const left = loop.pairs.filter((p) => !p.done).length;
  const allRated = left === 0;
  const raters = Math.max(0, ...loop.scores.map((x) => x.raters));
  // Pairs your Claude recorded are one run per side, and no script reads them yet.
  const scripted = loop.scores.some((x) => x.scriptTests > 0);
  // Pairs your Claude recorded are one run per side, even when a script checked some of their lines.
  const recorded = loop.pairs.some((p) => p.run);
  const runs = (side: "with" | "none") =>
    scripted && !recorded
      ? side === "with"
        ? " · worst of 3 runs"
        : " · best of 3 runs"
      : " · one run";
  return (
    <>
      <PageHeader
        back={{ href: `/jobs/${id}`, label: job.title }}
        eyebrow={`Job · ${job.title} · ${loop.runs} runs · ${loop.pairs.length - left} of ${loop.pairs.length} pairs rated`}
        title={
          allRated
            ? loop.title
            : scripted
              ? "Verdict so far: scripts only"
              : "Verdict so far: waiting for your rating"
        }
        lead={
          allRated
            ? loop.summary
            : scripted
              ? `Rate the ${left} remaining pair${left === 1 ? "" : "s"} and your marks join the score. Until then each skill is judged by its scripts.`
              : `Rate the ${left} remaining pair${left === 1 ? "" : "s"}. No script reads these outputs yet, so your marks are the whole score.`
        }
        art={allRated ? "results" : "after-run"}
        actions={
          !allRated && (
            <Button asChild>
              <Link
                href={`/jobs/${id}#rate`}
              >
                Rate the rest
              </Link>
            </Button>
          )
        }
      />
      <Section
        title="Each skill vs no skill · general score"
        note={
          <span className="text-caption">
            General score = (script tests passed + your points) ÷ (script tests
            + your criteria). Each part weighs as many promises as it covers.
          </span>
        }
      >
        <ul className="flex flex-col">
          {loop.scores.map((sc) => {
            const v = VERDICT[sc.verdict];
            return (
              <li
                key={sc.skillId}
                className="grid gap-group lg:grid-cols-[1.2fr_1fr_1fr_0.8fr] border-t rx-line py-default"
              >
                <div className="flex flex-col gap-tight items-start">
                  <span className="text-heading">{name(sc.skillId)}</span>
                  <span className="text-caption rx-muted">
                    {plural(sc.promises, "promise")} · {sc.scriptTests} tested
                    by scripts · {sc.rated} rated by you
                  </span>
                  {sc.noSignal?.length ? (
                    <span className="text-caption rx-muted">
                      {plural(sc.noSignal.length, "script check")} left out of the score: no side has broken{" "}
                      {sc.noSignal.length === 1 ? "it" : "them"} in any pair yet, so {sc.noSignal.length === 1 ? "it tells" : "they tell"} the
                      sides apart in none. Line {[...new Set(sc.noSignal.map((c) => c.n))].join(", ")}.
                    </span>
                  ) : null}
                  <Badge tone={v.tone}>
                    {v.tone === "success" ? (
                      <Check aria-hidden />
                    ) : (
                      <Minus aria-hidden />
                    )}{" "}
                    {v.word}
                  </Badge>
                </div>
                <SideCol
                  label={`With the skill${runs("with")}`}
                  part={sc.withSkill}
                />
                <SideCol label={`No skill${runs("none")}`} part={sc.noSkill} />
                {sc.tokens.withSkill + sc.tokens.noSkill > 0 && (
                  <div className="flex flex-col gap-map-x1">
                    <span className="text-caption rx-muted">
                      Tokens per run
                    </span>
                    <span className="text-data font-data">
                      {k(sc.tokens.withSkill)} vs{" "}
                      {k(sc.tokens.noSkill).replace("about ", "")}
                    </span>
                    <span className="text-caption rx-muted">
                      shown, never breaks a tie
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Section>
      {loop.disagreements
        .filter((d) =>
          loop.pairs.some((p) => p.skillId === d.skillId && p.done),
        )
        .map((d) => (
          <section
            key={d.id}
            className="rx-warning-bg rx-radius p-container flex flex-col gap-tight"
          >
            <p className="text-label flex items-center gap-tight">
              <CircleAlert className="size-[var(--size-icon)]" aria-hidden />{" "}
              You and the scripts disagree
            </p>
            <p className="text-body">{d.text}</p>
            {d.accepted ? (
              <Link
                href={`/jobs/${id}/test-added?d=${d.id}`}
                className="text-label rx-link underline underline-offset-4"
              >
                Test added: {d.proposedTest}
              </Link>
            ) : (
              <div className="flex flex-wrap items-center gap-default">
                <AcceptTest
                  jobId={id}
                  disagreementId={d.id}
                  disabled={!snap.sample}
                />
                <span className="text-caption">
                  Proposed: “{d.proposedTest}”
                </span>
              </div>
            )}
          </section>
        ))}
      <p className="flex flex-wrap items-center gap-tight text-caption rx-muted">
        <Badge tone="neutral">
          {raters === 0
            ? "No raters yet"
            : raters < 3
              ? `${raters} rater · low confidence`
              : `${raters} raters`}
        </Badge>
        {scripted && recorded
          ? "Helps = the skill's side scores higher than the no-skill side, on the script checks and your marks together."
          : scripted
          ? "Helps = the worst run with the skill beats the best run without it, on the general score."
          : "Helps = the skill's side scores higher than the no-skill side on your marks."}
      </p>
      {scripted && (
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
                  <TableCell className="text-label">
                    {name(sc.skillId)}
                  </TableCell>
                  <TableCell numeric>
                    {pct(sc.scriptsOnly.withSkill)} vs{" "}
                    {pct(sc.scriptsOnly.noSkill)}
                  </TableCell>
                  <TableCell numeric>
                    {sc.raters
                      ? `${pct(generalScore(sc.withSkill))} vs ${pct(generalScore(sc.noSkill))}`
                      : "Not rated yet"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="text-caption rx-muted">
            When a script and your rating test the same promise, the script
            wins.
          </p>
        </Section>
      )}
    </>
  );
}
