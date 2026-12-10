"use client";
import { useRouter } from "next/navigation";
import { Fragment, useRef, useState, useTransition } from "react";
import { Star } from "lucide-react";
import { Badge } from "@ds/badge";
import { Logo } from "@/components/shell/Logo";
import { blindSides } from "@/lib/blind-pair";
import { changedParts } from "@/lib/diff";
import type { PairLineCheck, RatingPair, RatingValue } from "@/src/api/schema";
import { cn } from "@/design-system/src/lib/utils";

/** Stars: 1 = Not met (0), 2 = Partly (0.5), 3 = Met (1). The words stay as labels. */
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

/** One output line, with the words the other side doesn't have underlined in cobalt. */
function Marked({ text, other }: { text: string; other?: string }) {
  if (other === undefined) return <>{text}</>;
  return (
    <>
      {changedParts(text, other).map((p, i) =>
        p.changed ? (
          <span key={i} className="rx-diff">
            {p.text}
          </span>
        ) : (
          <Fragment key={i}>{p.text}</Fragment>
        ),
      )}
    </>
  );
}

/** One side of a script-checked line: how many items hold a text the line bans, and which. */
function Broke({ side, label }: { side: PairLineCheck["withSkill"]; label: string }) {
  const n = side.broken.length;
  const fails = side.pass === undefined ? n > 0 : !side.pass;
  return (
    <span className="flex flex-col gap-map-x1">
      <span className="text-caption rx-muted md:hidden">{label}</span>
      <span className={cn("text-label", fails ? "rx-danger" : "rx-success")}>
        {side.why ? (fails ? "Breaks it" : "Keeps it") : `${n} of ${side.items} break it`}
      </span>
      {n > 0 && <span className="text-caption font-data rx-muted rx-name">{side.broken.join(", ")}</span>}
      {side.why && <span className="text-caption rx-muted">{side.why}</span>}
    </span>
  );
}

const GRID = "grid md:grid-cols-[16rem_minmax(0,1fr)_minmax(0,1fr)]";
const BAND = "grid md:grid-cols-[minmax(0,1fr)_11rem_11rem] items-center gap-x-default";

/**
 * The compare sheet. One grid under a tab
 * that names the test: key, what the skill wrote, what no skill wrote, read across. Under it,
 * the rating band. It sits open on the page: every tap is saved, and the pair saves itself
 * once both sides of every line are rated.
 */
export function RatePair({ pair, skillName }: { pair: RatingPair; skillName: string }) {
  const router = useRouter();
  const [answers, setAnswers] = useState(pair.answers);
  // The latest answers, so fast taps never read a stale copy.
  const latest = useRef(pair.answers);
  // Saves run one after another, so the server never mixes up two taps.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const rated = pair.criteria.filter((c) => answers[c.id]?.skill && answers[c.id]?.none).length;
  const total = pair.criteria.length;
  const noSkill = new Map(pair.noSkill.map((r) => [r.key, r.text]));
  const keys = [...pair.withSkill.map((r) => r.key), ...pair.noSkill.map((r) => r.key).filter((k) => !pair.withSkill.some((w) => w.key === k))];
  const withSkill = new Map(pair.withSkill.map((r) => [r.key, r.text]));
  const blind = blindSides(pair.id);
  const labelOf = (side: "skill" | "none") => (side === blind.a ? "Side A" : "Side B");
  const textOf = (side: "skill" | "none", key: string) => (side === "skill" ? withSkill : noSkill).get(key) ?? "(nothing)";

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
      else if (complete) finish();
    });
  };

  function finish() {
    start(async () => {
      const r = await post({ action: "finish" });
      if (!r.ok) {
        setError(((await r.json()) as { message?: string }).message ?? "Couldn't finish this pair.");
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col">
      {pair.run && (
        <p className="flex flex-wrap items-center gap-tight pb-tight">
          <Badge tone="warning">Reported by Claude, not checked</Badge>
          <span className="text-caption rx-muted">Your Claude ran both sides and sent these outputs. Rerunix did not watch the runs.</span>
        </p>
      )}
      <p className="rx-sheet-tab self-start">
        <Logo size="small" />
        <span className="text-label">Side A vs Side B</span>
        <Badge tone="neutral">Blind</Badge>
        <span className="text-caption rx-muted">
          · Pair {pair.index} of {pair.of} · <span className="font-data">{pair.file}</span>
        </span>
      </p>
      <section className="rx-sheet" aria-label="Side A vs Side B blind compare">
        <p className="text-caption rx-muted px-container pt-default">
          Side A and Side B are swapped at random per pair. You rate without knowing which run followed {skillName}.
        </p>
        <div className={cn(GRID, "max-md:hidden")}>
          <h3 className="text-heading px-container py-default">What each wrote</h3>
          <p className="text-label rx-link flex items-center gap-tight px-container py-default border-l rx-line">
            <span className="rx-dot" aria-hidden />
            {labelOf(blind.a)}
          </p>
          <p className="text-label flex items-center gap-tight px-container py-default border-l rx-line">
            <span className="rx-dot rx-dot-open" aria-hidden />
            {labelOf(blind.b)}
          </p>
        </div>
        {keys.map((k, i) => (
          <div key={k} className={cn(GRID, "border-t rx-line")}>
            <p className="flex items-baseline gap-tight px-container pt-default md:py-default">
              <span className="text-caption font-data rx-muted">{String(i + 1).padStart(2, "0")}</span>
              <span className="text-data font-data rx-muted">{k}</span>
            </p>
            <div className="flex flex-col gap-map-x1 px-container py-tight md:py-default md:border-l rx-line">
              <span className="text-caption rx-link md:hidden">{labelOf(blind.a)}</span>
              <p className="text-body">
                <Marked text={textOf(blind.a, k)} other={textOf(blind.b, k)} />
              </p>
            </div>
            <div className="flex flex-col gap-map-x1 px-container pt-tight pb-default md:py-default md:border-l rx-line">
              <span className="text-caption rx-muted md:hidden">{labelOf(blind.b)}</span>
              <p className="text-body">{textOf(blind.b, k)}</p>
            </div>
          </div>
        ))}
        {pair.lineChecks && pair.lineChecks.length > 0 && (
          <div className="border-t rx-line flex flex-col px-container py-default gap-tight">
            <div className={BAND}>
              <div className="flex flex-wrap items-baseline gap-x-default gap-y-map-x1">
                <h3 className="text-heading">Checked by a script</h3>
                <span className="text-caption rx-muted">
                  {pair.lineChecks.length === 1 ? "1 line" : `${pair.lineChecks.length} lines`} · you do not rate {pair.lineChecks.length === 1 ? "it" : "these"}
                </span>
              </div>
              <span className="text-caption rx-link max-md:hidden">{labelOf("skill")}</span>
              <span className="text-caption rx-muted max-md:hidden">{labelOf("none")}</span>
            </div>
            {pair.lineChecks.map((c) => (
              <div key={`${c.lineId}:${c.kind ?? ""}`} className={cn(BAND, "items-start gap-y-map-x1 py-map-x2")}>
                <p className="text-body">
                  <span className="text-caption font-data rx-muted">Line {c.n}</span> {c.text}
                  {c.checks ? (
                    <span className="block text-caption rx-muted">
                      Checks: {c.checks}
                      {c.strength === "proxy" ? " A proxy: it catches a clear break, not every break." : ""}
                    </span>
                  ) : null}
                </p>
                <Broke side={c.withSkill} label={labelOf("skill")} />
                <Broke side={c.noSkill} label={labelOf("none")} />
              </div>
            ))}
            <p className="text-caption rx-muted">
              Each check is filled from the line&apos;s own words. Both outputs are as Claude reported them; Rerunix has not checked them
              against the session.
              {pair.testPack ? (
                <>
                  {" "}Test pack <span className="font-data">{pair.testPack}</span>: each test was proven on made-up samples before this run.
                </>
              ) : null}
            </p>
          </div>
        )}
        <div className="rx-sheet-seam border-t rx-line" aria-hidden />
        <div className="rx-sheet-band border-t rx-line flex flex-col px-container py-default gap-tight">
          <div className={BAND}>
            <div className="flex flex-wrap items-baseline gap-x-default gap-y-map-x1">
              <h3 className="text-heading">Your rating</h3>
              <span className={cn("text-caption", rated === total ? "rx-success" : "rx-muted")}>
                {rated} of {total} lines rated · every tap is saved
              </span>
            </div>
            <span className="text-caption rx-link max-md:hidden">{labelOf(blind.a)}</span>
            <span className="text-caption rx-muted max-md:hidden">{labelOf(blind.b)}</span>
          </div>
          {pair.criteria.map((c) => (
            <div key={c.id} className={cn(BAND, "gap-y-map-x1 py-map-x2")}>
              <p className="text-body">{c.text}</p>
              <span className="flex items-center gap-tight">
                <span className="text-caption rx-link md:hidden">{labelOf(blind.a)}</span>
                <Choice label={`${c.text}: ${labelOf(blind.a)}`} value={answers[c.id]?.[blind.a]} onChange={(v) => rate(c.id, blind.a, v)} />
              </span>
              <span className="flex items-center gap-tight">
                <span className="text-caption rx-muted md:hidden">{labelOf(blind.b)}</span>
                <Choice label={`${c.text}: ${labelOf(blind.b)}`} value={answers[c.id]?.[blind.b]} onChange={(v) => rate(c.id, blind.b, v)} />
              </span>
            </div>
          ))}
          <p className="text-caption rx-muted">
            Each line is a promise from the skill that no script can check. 3 stars Met = 1, 2 Partly = 0.5, 1 Not met = 0.
            {pair.run ? ` Runs are as Claude reported them; sides are blind until you finish.` : ""}
          </p>
          {error && (
            <p role="alert" className="text-body rx-danger">
              {error}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
