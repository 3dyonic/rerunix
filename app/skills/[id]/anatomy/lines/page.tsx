import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel, Section } from "@/components/parts";
import { Button } from "@/components/ui/button";
import { Badge } from "@ds/badge";
import { ArrowRight, Check, CircleAlert, Hash, LayoutTemplate } from "lucide-react";
import { getSnapshot } from "@/lib/server";
import { findSkill } from "@/src/core/data";
import { anatomyFor, lineHold, unsortedWhy } from "@/src/core/anatomy-view";
import { observedUse } from "@/src/core/real-use";
import { cn } from "@/design-system/src/lib/utils";

const KIND = {
  when: { word: "When", icon: ArrowRight },
  input: { word: "Input", icon: ArrowRight },
  step: { word: "Step", icon: Hash },
  rule: { word: "Rule", icon: CircleAlert },
  output: { word: "Output", icon: LayoutTemplate },
  promise: { word: "Promise", icon: Check },
  unsorted: { word: "Unsorted", icon: ArrowRight },
} as const;

const FILTERS = [
  { key: "", word: "All" },
  { key: "words", word: "Words only" },
  { key: "template", word: "Template" },
  { key: "tool", word: "Tool" },
  { key: "script", word: "Names a script" },
] as const;

export default async function Lines({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ line?: string; held?: string }> }) {
  const { id } = await params;
  const { line, held } = await searchParams;
  const snap = await getSnapshot();
  const a = anatomyFor(snap, id);
  if (!findSkill(snap, id) || !a) notFound();
  const every = [...a.lines].sort((x, y) => x.n - y.n);
  const observed = observedUse(snap, id);
  const lines = held ? every.filter((l) => l.heldBy === held) : every;
  const sel = every.find((l) => l.id === (line ?? a.focusLine)) ?? every[0];
  const sections = [...new Set(lines.map((l) => l.section))];
  const q = (extra: Record<string, string | undefined>) => {
    const u = new URLSearchParams(Object.entries({ held, line, ...extra }).filter((e): e is [string, string] => !!e[1]));
    return `?${u}`;
  };
  return (
    <>
      <Section title="Every line that asks for something, with what holds it." note="Pick a line to see what it asks, what holds it today, and what Rerunix can check.">
        {null}
      </Section>
      <div className="flex flex-col gap-default">
        <section className="rx-card p-container flex flex-col gap-default">
          <nav aria-label="Held by" className="flex flex-wrap gap-map-x1">
            {FILTERS.map((f) => {
              const n = f.key ? every.filter((l) => l.heldBy === f.key).length : every.length;
              const on = (held ?? "") === f.key;
              return (
                <Link
                  key={f.key}
                  href={q({ held: f.key || undefined })}
                  scroll={false}
                  aria-current={on ? "true" : undefined}
                  className={cn("text-label px-default py-map-x2 rx-radius-control", on ? "border rx-line-strong rx-fg" : "rx-fg hover:rx-highlight")}
                >
                  {f.word} {n}
                </Link>
              );
            })}
          </nav>
          {sections
            .filter((sec) => lines.some((l) => l.section === sec))
            .map((sec) => (
              <div key={sec} className="flex flex-col">
                <h3 className="text-label py-map-x1">{sec}</h3>
                <ul className="flex flex-col">
                  {lines
                    .filter((l) => l.section === sec)
                    .map((l) => {
                      const K = KIND[l.kind];
                      return (
                        <li key={l.id}>
                          <Link
                            href={q({ line: l.id })}
                            scroll={false}
                            aria-current={l.id === sel.id ? "true" : undefined}
                            className={cn(
                              "grid grid-cols-[4ch_minmax(0,1fr)_7rem_9rem] items-center gap-default rx-row py-map-x1 px-map-x2 rx-radius-box border",
                              l.id === sel.id ? "rx-selected rx-line-selected" : "border-transparent hover:rx-highlight",
                            )}
                          >
                            <span className="text-caption rx-muted">{l.n}</span>
                            <span className={cn("text-label font-normal", l.kind === "output" && "font-data")}>{l.text}</span>
                            <span>
                              <Badge tone="neutral">
                                <K.icon aria-hidden /> {K.word}
                              </Badge>
                            </span>
                            <span className="text-caption rx-muted">{lineHold(l, observed).label}</span>
                          </Link>
                        </li>
                      );
                    })}
                </ul>
              </div>
            ))}
          <p className="text-caption rx-muted">
            Showing {lines.length} of {a.lines.length} lines
            {held && (
              <>
                {" · "}
                <Link href={q({ held: undefined })} scroll={false} className="rx-fg">
                  Show all
                </Link>
              </>
            )}
          </p>
        </section>
        <Panel>
          <p className="text-caption rx-muted">
            Line {sel.n} · {sel.section}
          </p>
          <p className="text-heading">“{sel.text}”</p>
          <dl className="flex flex-col gap-default">
            <div className="flex flex-col gap-map-x1">
              <dt className="text-label">What it asks</dt>
              <dd className="text-body">{sel.kind === "unsorted" ? `Not sorted: it sits ${unsortedWhy(sel)}.` : (sel.asks ?? `A ${sel.kind} line in ${sel.section}.`)}</dd>
            </div>
            <div className="flex flex-col gap-map-x1">
              <dt className="text-label">What holds it today</dt>
              <dd className="text-body">
                <span className="text-label">{lineHold(sel, observed).label}.</span>{" "}
                {lineHold(sel, observed).reason || (sel.heldBy === "words" ? "Words only. Claude may follow it or skip it." : "A fixed shape the output fills.")}
              </dd>
            </div>
            <div className="flex flex-col gap-map-x1">
              <dt className="text-label">What Rerunix can check</dt>
              <dd className="text-body">{sel.canCheck ?? "Not matched to a check kind yet."}</dd>
            </div>
          </dl>
          {(snap.mode === "real" || a.lineChecks.some((c) => c.lineId === sel.id)) && (
            <Button asChild>
              <Link href={`/skills/${id}/anatomy/lines/${sel.id}`}>Check what really happens</Link>
            </Button>
          )}
          <Button variant="ghost" asChild>
            <Link href={`/skills/${id}/source#L${sel.n}`}>Open SKILL.md at line {sel.n}</Link>
          </Button>
        </Panel>
      </div>
    </>
  );
}
