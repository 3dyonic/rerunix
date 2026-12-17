import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Circle, CircleDashed, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import { NoSkillMark, PageHeader, Section, SkillMark, SkillName, StateBadge } from "@/components/parts";
import { k, PassFail, Segments, VerdictBadge } from "@/components/jobs/parts";
import { getSnapshot } from "@/lib/server";
import { ago, plural } from "@/lib/format";
import { findJob, findLoop, findSkill, originLabel } from "@/src/core/data";
import { OpenRatings } from "@/components/rating/OpenRatings";
import { ContinueInClaude } from "@/components/common/ContinueInClaude";
import { ChatRatings } from "@/components/rating/ChatRatings";
import { JobRankingView } from "@/components/jobs/JobRanking";
import { jobVerdictFor } from "@/src/core/job-verdict";
import { resolveSkillPath } from "@/src/core/paths";
import path from "node:path";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const snap = await getSnapshot();
  return { title: findJob(snap, (await params).id)?.title ?? "Job" };
}

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snap = await getSnapshot();
  const job = findJob(snap, id);
  if (!job) notFound();
  const name = (skillId: string | null) => (skillId ? (findSkill(snap, skillId)?.name ?? skillId) : "Without a skill");
  const r = job.result;
  const canRun = snap.sample;
  // The ranking reads this repo's judged runs; the sample has none, so it shows only on real data.
  const ranked =
    snap.mode === "real"
      ? jobVerdictFor(
          job.claims.map((c) => {
            const sk = findSkill(snap, c.skillId);
            return { id: c.skillId, dir: sk ? path.dirname(resolveSkillPath(sk.path)) : null };
          }),
        )
      : null;
  const rankOf = new Map(ranked?.ranking.state === "ranked" ? ranked.ranking.ranks.map((k) => [k.skillId, k.rank]) : []);

  const runButton = canRun ? (
    <Button asChild variant={r ? "secondary" : "primary"}>
      <Link href={`/jobs/${job.id}/run`}>{r ? "Run again" : "Run this job"}</Link>
    </Button>
  ) : (
    <Button asChild>
      <Link href={`/test?job=${encodeURIComponent(job.id)}`}>Test this job</Link>
    </Button>
  );

  return (
    <>
      <PageHeader
        back={{ href: "/jobs", label: "All jobs" }}
        eyebrow={[job.category, r ? job.title : null, job.uses > 0 ? plural(job.uses, "use") : null].filter(Boolean).join(" · ")}
        aside={r ? <StateBadge state={job.state} /> : undefined}
        art="results"
        title={r ? r.title : job.title}
        lead={
          r
            ? r.summary
            : rankOf.size
              ? `${job.claims.length} skills say they do this job. Rerunix ranked ${rankOf.size === job.claims.length ? "them" : `${rankOf.size} of them`} from their fair runs, below.`
              : job.claims.length > 1
              ? `${job.claims.length} skills say they do this job. It hasn't been run yet, so we can't tell which one does it best.`
              : "One skill says it does this job. It hasn't been run yet, so we can't tell if it does better than no skill."
        }
        actions={
          <>
            {runButton}
            <ContinueInClaude ask={`Show me the job "${job.title}" (${job.id}) in Rerunix: which of my skills does it best, and what would proving it cost?`} />
            <span className="text-caption rx-muted">
              {r
                ? `Ran ${ago(r.ranAt)} · ${r.runs} runs · ${k(r.tokens)} tokens`
                : job.estimate
                  ? `${job.estimate.runs} runs · ${k(job.estimate.tokens)} tokens · you approve before it starts`
                  : canRun
                    ? ""
                    : "Your Claude runs it, you give the stars"}
            </span>
          </>
        }
      />

      {ranked && <JobRankingView ranking={ranked.ranking} verdict={ranked.verdict} changes={ranked.changes} name={(id) => name(id)} />}

      <OpenRatings snap={snap} pairs={findLoop(snap, job.id)?.pairs ?? []} jobId={job.id} scoreHref={`/jobs/${job.id}/score`} />

      <ChatRatings loop={findLoop(snap, job.id)} name={(id) => name(id)} />

      {r && (
        <Section title="Each skill vs no skill" note="Checks passed is the same in every run unless Runs agree says otherwise. Every number links to the runs behind it.">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Run with</TableHead>
                <TableHead>Checks passed</TableHead>
                <TableHead>Runs agree</TableHead>
                <TableHead>Tokens per run</TableHead>
                <TableHead>Verdict</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.sides.map((s) => (
                <TableRow key={s.skillId ?? "none"}>
                  <TableCell>
                    <span className="flex items-center gap-tight">
                      {s.skillId ? <SkillMark name={name(s.skillId)} size="small" /> : <NoSkillMark />}
                      <span className={s.skillId ? "text-body" : "text-body rx-muted"}>{name(s.skillId)}</span>
                    </span>
                  </TableCell>
                  <TableCell>
                    <Segments passed={s.passed} total={s.total} strong={s.verdict === "best" || s.verdict === "helps"} baseline={!s.skillId} />
                  </TableCell>
                  <TableCell numeric>
                    {s.runsAgree} of {s.runs}
                  </TableCell>
                  <TableCell numeric>{k(s.tokensPerRun)}</TableCell>
                  <TableCell>
                    {s.verdict === "baseline" ? <span className="text-caption rx-muted">Baseline</span> : <VerdictBadge verdict={s.verdict} />}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="text-caption rx-muted">Runs behind these numbers: {r.sides.flatMap((s) => s.runIds).join(", ")}</p>
        </Section>
      )}

      {r && (
        <Section title="Check by check" note={r.checkNote}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Check</TableHead>
                {r.sides.map((s) => (
                  <TableHead key={s.skillId ?? "none"}>{name(s.skillId)}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.byCheck.map((row) => (
                <TableRow key={row.checkId}>
                  <TableCell className="text-body">{job.checks.find((c) => c.id === row.checkId)?.label ?? row.checkId}</TableCell>
                  {r.sides.map((s) => (
                    <TableCell key={s.skillId ?? "none"}>
                      <PassFail value={row.results[s.skillId ?? "none"]} />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      )}
      {r && <p className="text-caption rx-muted">Rerunix runs this job again when one of these skills changes.</p>}

      {!r && (
        <div className="flex flex-col gap-default">
          <Section title="Skills that claim this job">
            <ul className="flex flex-col gap-group">
              {job.claims.map((c) => {
                const sk = findSkill(snap, c.skillId);
                return (
                  <li key={c.skillId} className="flex items-start gap-default">
                    <SkillMark name={sk?.name ?? c.skillId} />
                    <div className="flex flex-col gap-map-x1 min-w-0 flex-1">
                      <Link href={`/skills/${c.skillId}`} className="text-body rx-fg hover:underline underline-offset-4">
                        <SkillName name={sk?.name ?? c.skillId} />
                      </Link>
                      <span className="text-caption rx-muted">
                        {sk ? `${originLabel(sk)} · ` : ""}Says: {c.quote}
                        {c.line ? ` (SKILL.md line ${c.line})` : ""}
                      </span>
                    </div>
                    {rankOf.has(c.skillId) ? <span className="text-caption rx-muted">Ranked {rankOf.get(c.skillId)}</span> : <StateBadge state="not-run" />}
                  </li>
                );
              })}
              <li className="flex items-start gap-default">
                <span className="inline-flex size-[var(--size-control-compact)] items-center justify-center">
                  <NoSkillMark />
                </span>
                <div className="flex flex-col gap-map-x1 flex-1">
                  <span className="text-body rx-muted">Without a skill</span>
                  <span className="text-caption rx-muted">Same model and input, no skill loaded. This is the baseline.</span>
                </div>
                {rankOf.size ? <span className="text-caption rx-muted">Ran with each ranked skill</span> : <StateBadge state="not-run" />}
              </li>
            </ul>
          </Section>
          <Section
            title="How we check it"
            note={
              job.checks.length
                ? `${plural(job.checks.length, "check")}. Each one is a script, so the same output always gets the same result. No model grades.`
                : undefined
            }
          >
            {job.checks.length === 0 ? (
              <p className="text-body rx-muted flex gap-tight">
                <CircleDashed className="size-[var(--size-icon)] mt-map-x1 shrink-0" aria-hidden />
                <span>
                  {(findLoop(snap, job.id)?.pairs ?? []).some((p) => p.lineChecks?.length)
                    ? "A script checks the lines that ban a text, on both outputs of every recorded pair. The other promise lines go to your rating."
                    : "No script fits this job yet. Its promise lines go to your rating, so you judge it by hand."}
                </span>
              </p>
            ) : (
              <ul className="flex flex-col gap-tight">
                {job.checks.map((c) => (
                  <li key={c.id} className="flex items-start gap-tight">
                    {c.by === "script" ? (
                      <Circle className="size-[var(--size-icon)] mt-map-x1 rx-muted shrink-0" aria-hidden />
                    ) : (
                      <UserCheck className="size-[var(--size-icon)] mt-map-x1 rx-muted shrink-0" aria-hidden />
                    )}
                    <span className="text-body flex-1">
                      {c.label}
                      {c.by !== "script" && <span className="text-caption rx-muted"> · you rate</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-col gap-tight border-t rx-line pt-default">
              <p className="text-label">Sample input</p>
              {job.sampleInput ? (
                <p className="text-body rx-muted">{job.sampleInput}</p>
              ) : (
                <p className="text-body rx-muted flex gap-tight">
                  <CircleDashed className="size-[var(--size-icon)] mt-map-x1 shrink-0" aria-hidden />
                  Picked from your repo: real files where this job applies. Every skill gets the same input.
                </p>
              )}
            </div>
          </Section>
        </div>
      )}
    </>
  );
}
