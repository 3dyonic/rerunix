"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import type { RatingPair, RatingValue } from "@/src/api/schema";
import { cn } from "@/design-system/src/lib/utils";

/** Stars, from Yonatan (Dec 9): 1 = Not met (0), 2 = Partly (0.5), 3 = Met (1). The words stay as labels. */
const STARS: { value: RatingValue; label: string }[] = [
  { value: "not-met", label: "Not met" },
  { value: "partly", label: "Partly" },
  { value: "met", label: "Met" },
];

/** One line, one side: three small cobalt stars. The filled stars are your answer; click again to change it. */
function Choice({ value, onChange, label }: { value?: RatingValue; onChange: (v: RatingValue) => void; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const chosen = STARS.findIndex((s) => s.value === value);
  const lit = hover ?? chosen;
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center gap-tight" onMouseLeave={() => setHover(null)}>
      <span className="flex items-center">
        {STARS.map((o, i) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            aria-label={o.label}
            title={o.label}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
            onClick={() => onChange(o.value)}
            className="rx-star"
          >
            <Star aria-hidden className={cn("rx-star-icon", i <= lit && "rx-star-on")} />
          </button>
        ))}
      </span>
      <span className="text-caption rx-muted rx-star-word whitespace-nowrap">{lit >= 0 ? STARS[lit].label : ""}</span>
    </div>
  );
}

/**
 * The designed pair (4.3): the two outputs side by side, then one row per line to rate.
 * With no nextHref it sits open inside a page: every tap is saved, and the pair saves itself
 * as soon as both sides of every line are rated.
 */
export function RatePair({ pair, skillName, nextHref }: { pair: RatingPair; skillName: string; nextHref?: string }) {
  const router = useRouter();
  const [answers, setAnswers] = useState(pair.answers);
  // The latest answers, so fast taps never read a stale copy.
  const latest = useRef(pair.answers);
  // Saves run one after another, so the server never mixes up two taps.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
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
    const next = { ...latest.current, [criterionId]: { ...latest.current[criterionId], [side]: value } };
    latest.current = next;
    setAnswers(next);
    const complete = pair.criteria.every((c) => next[c.id]?.skill && next[c.id]?.none);
    queue.current = queue.current.then(async () => {
      const r = await post({ action: "rate", criterionId, side, value });
      if (!r.ok) setError("That rating wasn't saved. Try again.");
      else if (!nextHref && complete) finish();
    });
  };

  function finish() {
    start(async () => {
      const r = await post({ action: "finish" });
      if (!r.ok) {
        setError(((await r.json()) as { message?: string }).message ?? "Couldn't finish this pair.");
        return;
      }
      if (nextHref) router.push(nextHref);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-group">
      <div className="grid gap-default md:grid-cols-2">
        {[
          { title: skillName, rows: pair.withSkill },
          { title: "No skill", rows: pair.noSkill },
        ].map((side) => (
          <section key={side.title} className="rx-card p-container flex flex-col gap-default">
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
      <section className="rx-card p-container flex flex-col gap-default">
        <div className="flex flex-col gap-map-x1">
          <h2 className="text-heading">Rate each line for both versions</h2>
          <p className="text-caption rx-muted">
            Give each version 1 to 3 stars per line. Each line is a promise from the skill that no script can check. 3 stars Met = 1, 2 Partly = 0.5, 1 Not met = 0.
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
          {rated} of {total} rated · 3 stars Met 1, 2 Partly 0.5, 1 Not met 0
        </p>
        {error && (
          <p role="alert" className="text-body rx-danger">
            {error}
          </p>
        )}
        {nextHref ? (
          <div className="flex items-center gap-default">
            <Button disabled={rated < total || pending} onClick={finish}>
              Save and continue
            </Button>
            {rated < total && <span className="text-caption rx-muted">Rate both versions on every line to continue.</span>}
          </div>
        ) : (
          <p className="text-caption rx-muted">Every tap is saved. The pair is done when both versions have an answer on every line.</p>
        )}
      </section>
    </div>
  );
}
