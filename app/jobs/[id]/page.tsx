import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleDashed, ScrollText, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@ds/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import { PageHeader, Panel, Quote, Section, SkillMark, StateBadge } from "@/components/parts";
import { k, PassFail, VerdictBadge } from "@/components/jobs/parts";
import { getSnapshot } from "@/lib/server";
import { ago, plural } from "@/lib/format";
import { findJob, findSkill, PHASE_2 } from "@/src/core/data";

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

  const runButton = canRun ? (
    <Button asChild variant={r ? "secondary" : "primary"}>
      <Link href={`/jobs/${job.id}/run`}>{r ? "Run again" : "Run this job"}</Link>
    </Button>
  ) : (
    <Button disabled title={PHASE_2}>
      Run this job
    </Button>
  );

  return (
    <>
      <PageHeader
        back={{ href: "/jobs", label: "All jobs" }}
        eyebrow={
          <>
            #{job.category} · {plural(job.uses, "use")} · claimed by {plural(job.claims.length, "skill")}
          </>
        }
        title={r ? r.title : job.title}
        lead={
          r ? (
            <>
              <span className="text-label rx-fg">{job.title}.</span> {r.summary}
            </>
          ) : job.claims.length > 1 ? (
            `${job.claims.length} skills say they do this job. It hasn't been run yet, so we can't tell which one does it best.`
          ) : (
            "One skill says it does this job. It hasn't been run yet, so we can't tell if it does better than no skill."
          )
        }
        actions={
          <>
            {job.pendingRatings > 0 && (
              <Button asChild>
                <Link href={`/jobs/${job.id}/rate`}>Rate {plural(job.pendingRatings, "pair")}</Link>
              </Button>
            )}
            {runButton}
            <span className="text-caption rx-muted">
              {r
                ? `Ran ${ago(r.ranAt)} · ${r.runs} runs · ${k(r.tokens)} tokens`
                : job.estimate
                  ? `${job.estimate.runs} runs · ${k(job.estimate.tokens)} tokens · you approve before it starts`
                  : canRun
                    ? ""
                    : "Runs arrive in Phase 2"}
            </span>
          </>
        }
      />

      {job.pendingRatings > 0 && (
        <Panel className="rx-sunken">
          <p className="text-label">
            {plural(job.pendingRatings, "pair")} need your rating. Until you rate them, the verdict counts scripts only.
          </p>
        </Panel>
      )}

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
                      {s.skillId && <SkillMark name={name(s.skillId)} size="small" />}
                      <span className="text-label">{name(s.skillId)}</span>
                    </span>
                  </TableCell>
                  <TableCell numeric>
                    <span title={`Runs ${s.runIds.join(", ")}`}>
                      {s.passed} of {s.total}
                    </span>
                  </TableCell>
                  <TableCell numeric>
                    {s.runsAgree} of {s.runs}
                  </TableCell>
                  <TableCell numeric>{k(s.tokensPerRun)}</TableCell>
                  <TableCell>
                    <VerdictBadge verdict={s.verdict} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="text-caption rx-muted">Runs: {r.sides.flatMap((s) => s.runIds).join(", ")}</p>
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
          <p className="text-caption rx-muted">Rerunix runs this job again when one of these skills changes.</p>
        </Section>
      )}

      {!r && (
        <div className="grid gap-group lg:grid-cols-2">
          <Section title="Skills that claim this job">
            <ul className="flex flex-col gap-default">
              {job.claims.map((c) => {
                const sk = findSkill(snap, c.skillId);
                return (
                  <li key={c.skillId} className="flex gap-tight">
                    <SkillMark name={sk?.name ?? c.skillId} />
                    <div className="flex flex-col gap-map-x1 min-w-0">
                      <Link href={`/skills/${c.skillId}`} className="text-label hover:underline underline-offset-4">
                        {sk?.name ?? c.skillId}
                      </Link>
                      <Quote from={`by ${sk?.maker ?? "unknown"} · SKILL.md${c.line ? ` line ${c.line}` : ", description"}`}>{c.quote}</Quote>
                    </div>
                  </li>
                );
              })}
              <li className="flex flex-col gap-map-x1 border-t rx-line pt-default">
                <span className="text-label">Without a skill</span>
                <span className="text-caption rx-muted">Same model and input, no skill loaded. This is the baseline.</span>
              </li>
            </ul>
          </Section>
          <div className="flex flex-col gap-group">
            <Section
              title="How we check it"
              note={
                job.checks.length
                  ? `${plural(job.checks.length, "check")}. A script decides each one, so the same output always gets the same result. No model grades.`
                  : undefined
              }
            >
              {job.checks.length === 0 ? (
                <p className="text-body rx-muted rx-measure">
                  No checks fit this job yet. In Phase 2 Rerunix picks checks from a fixed set by reading the skills&apos; own promise
                  lines. Lines no script can check go to your rating list.
                </p>
              ) : (
                <ul className="flex flex-col">
                  {job.checks.map((c) => (
                    <li key={c.id} className="flex items-start gap-tight border-b rx-line py-map-x2">
                      {c.by === "script" ? (
                        <ScrollText className="size-[var(--size-icon)] mt-map-x1 rx-muted" aria-hidden />
                      ) : (
                        <UserCheck className="size-[var(--size-icon)] mt-map-x1 rx-muted" aria-hidden />
                      )}
                      <div className="flex flex-col gap-map-x1 flex-1">
                        <span className="text-body">{c.label}</span>
                        {c.fromLine && <span className="text-caption rx-muted">From: {c.fromLine}</span>}
                      </div>
                      <Badge tone="neutral">{c.by === "script" ? (c.kind ?? "Script") : "You rate"}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <Section title="Sample input">
              {job.sampleInput ? (
                <p className="text-body rx-measure">{job.sampleInput}</p>
              ) : (
                <p className="text-body rx-muted rx-measure flex gap-tight">
                  <CircleDashed className="size-[var(--size-icon)] mt-map-x1 shrink-0" aria-hidden />
                  Picked from your repo in Phase 2: real files where this job applies. Every skill gets the same input.
                </p>
              )}
            </Section>
            <div>
              <StateBadge state={job.state} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
