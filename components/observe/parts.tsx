/**
 * Parts of the Real use screens (Figma "Audit proposals", 239:821 and 239:951): a line of the skill,
 * what the sessions show for it, and the one line that proves it. Counts with their sample size, never a score.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/design-system/src/lib/utils";
import { dayOnly, plural } from "@/lib/format";
import type { ObservedLine, ObservedUse } from "@/src/api/schema";

export type Tone = "followed" | "broken" | "skipped" | "none" | "says";

const TONE: Record<Tone, string> = {
  followed: "rx-success-bg rx-success",
  broken: "rx-danger-bg rx-fg",
  skipped: "rx-warning-bg rx-warning",
  none: "rx-sunken rx-muted",
  says: "border rx-line rx-muted",
};

export function StateChip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={cn("rx-chip w-fit text-caption font-semibold whitespace-nowrap", TONE[tone])}>{children}</span>;
}

/** What the sessions show for one line, worst first. Every chip carries the sample size. */
export function chipsOf(line: ObservedLine, judged: number): { label: string; tone: Tone }[] {
  const c = line.counts;
  const out: { label: string; tone: Tone }[] = [];
  if (c.broken) out.push({ label: `Broken in ${c.broken} of ${judged}`, tone: "broken" });
  if (c.skipped) out.push({ label: `Skipped in ${c.skipped} of ${judged}`, tone: "skipped" });
  if (c.followed) out.push({ label: `${line.check === "never-written" ? "Not written" : "Followed"} in ${c.followed} of ${judged}`, tone: "followed" });
  if (c["did-not-come-up"]) out.push({ label: `Did not come up in ${c["did-not-come-up"]} of ${judged}`, tone: "none" });
  return out;
}

/** The headline of one line, in the same words as its chips. */
export function lineHeadline(line: ObservedLine, judged: number): string {
  const parts = chipsOf(line, judged).map((c) => c.label);
  if (!parts.length) return "No session to count yet";
  const [first, ...rest] = parts;
  return [first.replace(` of ${judged}`, ` of ${plural(judged, "session")}`), ...rest.map((p) => p.replace(` of ${judged}`, ""))].join(". ") + ".";
}

/** Lines by what the sessions show. A line counts once, under the worst thing seen. */
export function tilesOf(o: ObservedUse): { n: number; label: string; sub: string; tone: Tone }[] {
  const broken = o.lines.filter((l) => l.counts.broken > 0);
  const skipped = o.lines.filter((l) => !l.counts.broken && l.counts.skipped > 0);
  const followed = o.lines.filter((l) => !l.counts.broken && !l.counts.skipped && l.counts.followed > 0);
  const none = o.lines.length - broken.length - skipped.length - followed.length;
  const of = `of ${plural(o.instructionLines, "line")}`;
  return [
    { n: followed.length, label: "Always followed", sub: of, tone: "followed" },
    { n: broken.length, label: "Broken at least once", sub: of, tone: "broken" },
    { n: skipped.length, label: "Skipped at least once", sub: of, tone: "skipped" },
    { n: none, label: "Did not come up", sub: of, tone: "none" },
    { n: o.onlySaysIt.length, label: "Only says it", sub: "nothing to check", tone: "says" },
  ];
}

export function Tiles({ o }: { o: ObservedUse }) {
  return (
    <ul className="grid rx-stats gap-tight">
      {tilesOf(o).map((t) => (
        <li key={t.label} className={cn("rx-radius-box px-default py-map-x3 flex flex-col", TONE[t.tone])}>
          <span className="text-title">{t.n}</span>
          <span className="text-label rx-fg">{t.label}</span>
          <span className="text-caption rx-muted">{t.sub}</span>
        </li>
      ))}
    </ul>
  );
}

export function Proof({ line, where }: { line: string; where?: ReactNode }) {
  return (
    <div className="rx-well flex flex-col gap-map-x1">
      <code className="text-data font-data break-all">{line}</code>
      {where && <span className="text-caption rx-muted">{where}</span>}
    </div>
  );
}

/** The latest proving line of a line: a broken one first, since that is the one to look at. */
export function proofOf(line: ObservedLine, timeZone?: string): { line: string; where: string } | null {
  const s = line.sessions.find((x) => x.state === "broken" && x.proof) ?? line.sessions.find((x) => x.proof);
  if (!s?.proof) return null;
  const who = s.state === "broken" ? `Written by Claude${s.file ? ` in ${s.file}` : ""}` : "Run by Claude";
  return { line: s.proof, where: `${who} · session of ${dayOnly(s.date, timeZone)}${s.turn !== undefined ? `, turn ${s.turn}` : ""}` };
}

/** A row of the line list: where the line is, what it asks, and what the sessions show. */
export function LineRow({
  where,
  kind,
  text,
  chips,
  proof,
  note,
  href,
  selected,
}: {
  where: string;
  kind: string;
  text: string;
  chips: { label: string; tone: Tone }[];
  proof?: { line: string; where: string } | null;
  note?: ReactNode;
  href?: string;
  selected?: boolean;
}) {
  return (
    <li className={cn("border rx-radius-box p-default flex flex-wrap gap-default", selected ? "rx-selected rx-line-selected" : "rx-surface rx-line")}>
      <span className="rx-observe-where text-data font-data rx-muted flex flex-col">
        <span>{where}</span>
        <span>{kind}</span>
      </span>
      <span className="flex flex-col gap-tight flex-1 rx-observe-text">
        {href ? (
          <Link href={href} className="text-body rx-fg hover:underline underline-offset-4">
            {text}
          </Link>
        ) : (
          <span className="text-body">{text}</span>
        )}
        {proof && <Proof line={proof.line} where={proof.where} />}
        {note && <span className="text-caption rx-muted">{note}</span>}
      </span>
      <span className="flex flex-col items-end gap-map-x1">
        {chips.map((c) => (
          <StateChip key={c.label} tone={c.tone}>
            {c.label}
          </StateChip>
        ))}
      </span>
    </li>
  );
}

const LEFT_OUT = {
  "skill changed since": (n: number) => `in ${n} the skill changed afterwards`,
  "loaded after a compaction": (n: number) => `in ${n} it was loaded after the session was compacted`,
} as const;

/** The sample, in a sentence: how many sessions count and why the others do not. */
export function sampleLine(o: ObservedUse): string {
  const left = o.notJudged.reduce((n, x) => n + x.sessions, 0);
  const base = `Read from ${plural(o.judged, "session")} in this repo where Claude loaded the skill.`;
  if (!left) return base;
  return `${base} ${left} more ${left === 1 ? "is" : "are"} left out: ${o.notJudged.map((x) => LEFT_OUT[x.reason](x.sessions)).join(", ")}.`;
}
