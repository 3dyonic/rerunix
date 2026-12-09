"use client";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@ds/checkbox";
import { Label } from "@ds/label";
import { Progress } from "@ds/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import type { Estimate } from "@/src/api/schema";
import { k } from "./parts";
import { NoSkillMark, SkillMark } from "@/components/parts";

type Side = { skillId: string | null; name: string; perRun: number; total: number };

/**
 * Estimate, allow, run. In sample mode the run is a replay of a recorded one: the bars move,
 * nothing is sent to a model and nothing changes in the repo.
 */
export function RunFlow({ jobId, estimate, sides, hasResult, needsRating }: { jobId: string; estimate: Estimate; sides: Side[]; hasResult: boolean; needsRating: boolean }) {
  const id = useId();
  const [allowed, setAllowed] = useState(false);
  const [started, setStarted] = useState(false);
  const [done, setDone] = useState<number[]>(sides.map(() => 0));
  const per = estimate.runsPerSide;
  const finished = done.every((d) => d >= per);

  useEffect(() => {
    if (!started || finished) return;
    const t = setTimeout(() => {
      setDone((d) => {
        const next = [...d];
        // Three at a time, like the real runner: the least-advanced sides move first.
        const order = next.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]).slice(0, estimate.parallel);
        for (const [, i] of order) if (next[i] < per) next[i]++;
        return next;
      });
    }, 700);
    return () => clearTimeout(t);
  }, [started, finished, done, per, estimate.parallel]);

  const total = done.reduce((a, b) => a + b, 0);

  if (!started) {
    return (
      <div className="flex flex-col gap-default">
        <div className="grid gap-default rx-stats">
          <Fact big={`${estimate.runs} runs`} small={`${sides.length} ways × ${per} runs each`} />
          <Fact big={`About ${k(estimate.tokens).replace("about ", "")} tokens`} small={estimate.model} />
          <Fact big={`About ${estimate.minutes} minutes`} small={`${estimate.parallel} runs at a time`} />
        </div>
        <section className="flex flex-col gap-tight pt-map-x2">
          <h3 className="text-heading">Where the tokens go</h3>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Run with</TableHead>
                <TableHead>Per run</TableHead>
                <TableHead>{per} runs</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sides.map((s) => (
                <TableRow key={s.skillId ?? "none"}>
                  <TableCell>
                    <span className="flex items-center gap-tight">
                      {s.skillId ? <SkillMark name={s.name} size="small" /> : <NoSkillMark />}
                      <span className={s.skillId ? "text-body" : "text-body rx-muted"}>{s.name}</span>
                    </span>
                  </TableCell>
                  <TableCell numeric>{k(s.perRun)}</TableCell>
                  <TableCell numeric>{k(s.total)}</TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableCell className="text-label">Total</TableCell>
                <TableCell />
                <TableCell numeric>{k(estimate.tokens)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </section>
        <div className="flex flex-col gap-default">
          <div className="flex items-start gap-tight rx-sunken rx-radius-control p-default">
            <Checkbox id={id} checked={allowed} onCheckedChange={(v) => setAllowed(v === true)} />
            <Label htmlFor={id} className="text-body">
              Allow Rerunix to send this input to the model and spend about {k(estimate.tokens).replace("about ", "")} tokens.
            </Label>
          </div>
          <div className="flex items-center gap-default">
            <Button disabled={!allowed} onClick={() => setStarted(true)}>
              Start {estimate.runs} runs
            </Button>
            <Button variant="ghost" asChild>
              <Link href={`/jobs/${jobId}`}>Cancel</Link>
            </Button>
            {!allowed && <span className="text-caption rx-muted">Tick the box to start.</span>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-group">
      <p role="status" className="text-heading">
        {finished ? `All ${estimate.runs} runs finished. The check scripts read every output.` : `Running ${total} of ${estimate.runs}…`}
      </p>
      <ul className="flex flex-col gap-default rx-measure">
        {sides.map((s, i) => (
          <li key={s.skillId ?? "none"} className="flex flex-col gap-map-x1">
            <div className="flex justify-between gap-default">
              <span className="text-label">{s.name}</span>
              <span className="text-data font-data rx-muted">
                {done[i]} of {per}
              </span>
            </div>
            <Progress value={(done[i] / per) * 100} aria-label={`${s.name}: ${done[i]} of ${per} runs`} />
          </li>
        ))}
      </ul>
      {finished && (
        <div className="flex flex-wrap items-center gap-default">
          {needsRating ? (
            <Button asChild>
              <Link href={`/jobs/${jobId}/rate`}>Rate the outputs</Link>
            </Button>
          ) : hasResult ? (
            <Button asChild>
              <Link href={`/jobs/${jobId}`}>See results</Link>
            </Button>
          ) : (
            <p className="text-body rx-muted rx-measure">
              This sample job has no recorded result. Real runs and their results arrive in Phase 2.
            </p>
          )}
          <Button variant="ghost" asChild>
            <Link href={`/jobs/${jobId}`}>Back to job</Link>
          </Button>
        </div>
      )}
    </div>
  );
}

function Fact({ big, small }: { big: string; small: string }) {
  return (
    <div className="rx-sunken rx-radius-control p-default flex flex-col gap-map-x1">
      <span className="text-title">{big}</span>
      <span className="text-caption rx-muted">{small}</span>
    </div>
  );
}
