"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import type { RatingPair, RatingValue } from "@/src/api/schema";
import { cn } from "@/design-system/src/lib/utils";

const OPTIONS: { value: RatingValue; label: string }[] = [
  { value: "met", label: "Met" },
  { value: "partly", label: "Partly" },
  { value: "not-met", label: "Not met" },
];

/** One criterion, one side: Met, Partly or Not met, as a group of toggle buttons. */
function Choice({ value, onChange, label }: { value?: RatingValue; onChange: (v: RatingValue) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-nowrap gap-map-x1">
      {OPTIONS.map((o) => (
        <Button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
         
          variant={value === o.value ? "primary" : "secondary"}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </Button>
      ))}
    </div>
  );
}

export function RatePair({ pair, skillName, nextHref }: { pair: RatingPair; skillName: string; nextHref: string }) {
  const router = useRouter();
  const [answers, setAnswers] = useState(pair.answers);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const rated = pair.criteria.filter((c) => answers[c.id]?.skill && answers[c.id]?.none).length;
  const total = pair.criteria.length;

  const post = (body: object) =>
    fetch(`/api/jobs/${pair.jobId}/ratings`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pairId: pair.id, ...body }),
    });

  const rate = (criterionId: string, side: "skill" | "none", value: RatingValue) => {
    setAnswers((a) => ({ ...a, [criterionId]: { ...a[criterionId], [side]: value } }));
    void post({ action: "rate", criterionId, side, value }).then((r) => {
      if (!r.ok) setError("That rating wasn't saved. Try again.");
    });
  };

  const finish = () =>
    start(async () => {
      const r = await post({ action: "finish" });
      if (!r.ok) {
        setError(((await r.json()) as { message?: string }).message ?? "Couldn't finish this pair.");
        return;
      }
      router.push(nextHref);
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-group">
      <div className="grid gap-default md:grid-cols-2">
        {[
          { title: skillName, rows: pair.withSkill },
          { title: "No skill", rows: pair.noSkill },
        ].map((side) => (
          <section key={side.title} className="rx-surface border rx-line rx-radius p-container flex flex-col gap-default">
            <h2 className="text-heading">{side.title}</h2>
            <dl className="flex flex-col gap-tight">
              {side.rows.map((r) => (
                <div key={r.key} className="flex flex-col gap-map-x1">
                  <dt className="text-data font-data rx-muted">{r.key}</dt>
                  <dd className="text-body">{r.text}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <section className="rx-surface border rx-line rx-radius p-container flex flex-col gap-default">
        <div className="flex flex-col gap-map-x1">
          <h2 className="text-heading">Rate each line for both versions</h2>
          <p className="text-caption rx-muted">
            Tap one answer per version. Each line is a promise from the skill that no script can check. Met = 1, Partly = 0.5, Not met = 0.
          </p>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Criterion</TableHead>
              <TableHead>{skillName}</TableHead>
              <TableHead>No skill</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pair.criteria.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="text-body py-map-x2">“{c.text}”</TableCell>
                <TableCell className="py-map-x2">
                  <Choice label={`${c.text}: ${skillName}`} value={answers[c.id]?.skill} onChange={(v) => rate(c.id, "skill", v)} />
                </TableCell>
                <TableCell className="py-map-x2">
                  <Choice label={`${c.text}: no skill`} value={answers[c.id]?.none} onChange={(v) => rate(c.id, "none", v)} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className={cn("text-caption", rated === total ? "rx-success" : "rx-muted")}>
          {rated} of {total} rated · Met 1, Partly 0.5, Not met 0
        </p>
        {error && (
          <p role="alert" className="text-body rx-danger">
            {error}
          </p>
        )}
        <div className="flex items-center gap-default">
          <Button disabled={rated < total || pending} onClick={finish}>
            Save and continue
          </Button>
          {rated < total && <span className="text-caption rx-muted">Rate both versions on every line to continue.</span>}
        </div>
      </section>
    </div>
  );
}
