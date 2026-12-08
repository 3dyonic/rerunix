import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel, Section } from "@/components/parts";
import { Button } from "@/components/ui/button";
import { HeldBadge } from "@/components/anatomy/parts";
import { getSnapshot } from "@/lib/server";
import { findSkill } from "@/src/core/data";
import { cn } from "@/design-system/src/lib/utils";

export default async function Lines({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ line?: string }> }) {
  const { id } = await params;
  const { line } = await searchParams;
  const snap = await getSnapshot();
  const a = snap.anatomies.find((x) => x.skillId === id);
  if (!findSkill(snap, id) || !a) notFound();
  const lines = [...a.lines].sort((x, y) => x.n - y.n);
  const sel = lines.find((l) => l.id === (line ?? a.focusLine)) ?? lines[0];
  const sections = [...new Set(lines.map((l) => l.section))];
  return (
    <Section title="SKILL.md line by line" note="Every line that asks for something, with what holds it. Pick a line to see what it asks, what holds it today, and what Rerunix can check.">
      <div className="grid gap-group lg:grid-cols-[1fr_24rem] items-start">
        <div className="flex flex-col gap-default">
          {sections.map((s) => (
            <div key={s} className="flex flex-col">
              <h3 className="text-caption rx-muted py-map-x1">{s}</h3>
              <ul className="flex flex-col">
                {lines
                  .filter((l) => l.section === s)
                  .map((l) => (
                    <li key={l.id}>
                      <Link
                        href={`?line=${l.id}`}
                        scroll={false}
                        aria-current={l.id === sel.id ? "true" : undefined}
                        className={cn(
                          "grid rx-lines items-center gap-default rx-row px-map-x2 border-l-2",
                          l.id === sel.id ? "rx-selected rx-line-selected" : "border-transparent hover:rx-highlight",
                        )}
                      >
                        <span className="text-data font-data rx-muted text-right">{l.n}</span>
                        <span className="text-body">{l.text}</span>
                        <HeldBadge by={l.heldBy} />
                      </Link>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          <p className="text-caption rx-muted">
            Showing {lines.length} of {a.instructionLines} instruction lines.
          </p>
        </div>
        <Panel className="sticky top-group">
          <p className="text-caption rx-muted">
            Line {sel.n} · {sel.section}
          </p>
          <p className="text-heading">“{sel.text}”</p>
          <dl className="flex flex-col gap-default">
            <div className="flex flex-col gap-map-x1">
              <dt className="text-label">What it asks</dt>
              <dd className="text-body">{sel.asks ?? `A ${sel.kind} line in ${sel.section}.`}</dd>
            </div>
            <div className="flex flex-col gap-map-x1">
              <dt className="text-label">What holds it today</dt>
              <dd className="text-body">{sel.holdsToday ?? (sel.heldBy === "words" ? "Words only. Claude may follow it or skip it." : "A fixed shape the output fills.")}</dd>
            </div>
            <div className="flex flex-col gap-map-x1">
              <dt className="text-label">What Rerunix can check</dt>
              <dd className="text-body">{sel.canCheck ?? "Not matched to a check kind yet."}</dd>
            </div>
          </dl>
          {a.lineChecks.some((c) => c.lineId === sel.id) && (
            <Button variant="secondary" asChild>
              <Link href={`/skills/${id}/anatomy/lines/${sel.id}`}>Check this line</Link>
            </Button>
          )}
        </Panel>
      </div>
    </Section>
  );
}
