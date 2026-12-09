/**
 * Small parts the screens share, composed only from the design system's components and tokens.
 */
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { ArrowLeft, CircleAlert, CircleCheck, CircleDashed, Clock, FlaskConical, RefreshCw } from "lucide-react";
import { Badge } from "@ds/badge";
import { cn } from "@/design-system/src/lib/utils";
import { hue } from "@/lib/format";
import type { ProofState } from "@/src/api/schema";

/**
 * The head card of a screen (Figma "Hero"): eyebrow, title, one line, actions, and an
 * illustration on the right when the screen has one. The back link sits above the card.
 */
export function PageHeader({
  eyebrow,
  title,
  lead,
  actions,
  back,
  art,
  aside,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
  /** An illustration name in public/illustrations, shown on the right. */
  art?: string;
  /** Anything else for the top-right corner, such as a uses count or a badge. */
  aside?: ReactNode;
}) {
  return (
    <>
      {back && (
        <Link href={back.href} className="inline-flex items-center gap-map-x1 text-label rx-link w-fit py-map-x2">
          <ArrowLeft className="size-[var(--size-icon)]" aria-hidden /> {back.label}
        </Link>
      )}
      <header className="rx-card p-container flex flex-wrap items-center justify-between gap-group">
        <div className="flex flex-col gap-tight min-w-0 flex-1">
          {eyebrow && <div className="rx-chapter">{eyebrow}</div>}
          <h1 className="text-display">{title}</h1>
          {lead && <div className="text-body rx-muted rx-measure">{lead}</div>}
          {actions && <div className="flex flex-wrap items-center gap-default pt-map-x2">{actions}</div>}
        </div>
        {aside && <div className="self-start flex flex-col items-end gap-tight">{aside}</div>}
        {art && <Art src={art} />}
      </header>
    </>
  );
}

/* eslint-disable @next/next/no-img-element */
/**
 * One of the unicorn illustrations, as crisp pixel art (scripts/art/pixelate.py). `src` is the
 * name without extension; each file pixel is drawn as a whole number of screen pixels, never resampled.
 */
export function Art({ src, wide }: { src: string; wide?: boolean }) {
  return (
    <img
      src={`/illustrations/${src}${wide ? "-wide" : ""}.png`}
      alt=""
      width={wide ? 240 : 160}
      height={wide ? 135 : 90}
      className={cn("shrink-0", wide ? "rx-art-wide" : "rx-art")}
    />
  );
}

/** A white card with a heading: how every block below the head card is drawn in Figma. */
export function Section({
  title,
  note,
  actions,
  children,
  className,
  bare,
  art,
}: {
  title?: ReactNode;
  note?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  /** No card, for a grid of cards. */
  bare?: boolean;
  /** An illustration beside the heading, for the first card of a tab. */
  art?: string;
}) {
  return (
    <section className={cn("flex flex-col gap-default", !bare && "rx-card p-container", className)}>
      {(title || actions) && (
        <div className={cn("flex flex-wrap justify-between gap-default", art ? "items-center" : "items-end")}>
          <div className="flex flex-col gap-map-x1 flex-1 min-w-0">
            {title && <h2 className={art ? "text-title" : "text-heading"}>{title}</h2>}
            {note && <p className="text-body rx-muted rx-measure">{note}</p>}
          </div>
          {actions}
          {art && <Art src={art} />}
        </div>
      )}
      {children}
    </section>
  );
}

// Literal class names, so Tailwind finds them in the source.
const HUES = { 1: "rx-hue-1", 2: "rx-hue-2", 3: "rx-hue-3", 4: "rx-hue-4", 5: "rx-hue-5" } as const;
const INKS = { 1: "rx-ink-1", 2: "rx-ink-2", 3: "rx-ink-3", 4: "rx-ink-4", 5: "rx-ink-5" } as const;

/** The class that colours a category's tag and rule. */
export function inkFor(category: string): string {
  return INKS[hue(category)];
}

/** "# Design systems": a job's category, coloured by its name. */
export function Category({ name }: { name: string }) {
  return (
    <p className={cn("text-label", inkFor(name))}>
      <span aria-hidden># </span>
      {name}
    </p>
  );
}

/** "14 uses", the number large. */
export function Uses({ n }: { n: number }) {
  return (
    <p className="flex items-baseline gap-map-x1 whitespace-nowrap">
      <span className="text-title rx-fg">{n}</span>
      <span className="text-caption rx-muted">uses</span>
    </p>
  );
}

/** The dashed box that stands for "Without a skill". */
export function NoSkillMark() {
  return <span aria-hidden className="inline-block shrink-0 size-[var(--size-icon)] p-map-x1 box-content rx-dashed rx-radius-control" />;
}

/** A favicon-style tile with the skill's first letter, coloured by name. */
export function SkillMark({ name, size = "default" }: { name: string; size?: "small" | "default" | "large" }) {
  return (
    <span
      aria-hidden
      className={cn(
        HUES[hue(name)],
        `inline-flex shrink-0 items-center justify-center rx-radius-control text-label`,
        size === "large"
          ? "size-[var(--space-gap-section)] text-title"
          : size === "small"
            ? "size-[var(--size-icon)] p-map-x1 box-content text-caption"
            : "size-[var(--size-control-compact)]",
      )}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

const STATE: Record<ProofState, { tone: "neutral" | "success" | "warning"; word: string; icon: typeof CircleCheck }> = {
  "not-run": { tone: "neutral", word: "Not run yet", icon: CircleDashed },
  proven: { tone: "success", word: "Proven", icon: CircleCheck },
  changed: { tone: "warning", word: "Changed since proof", icon: RefreshCw },
  "needs-rating": { tone: "neutral", word: "Needs your rating", icon: Clock },
  "cant-read": { tone: "warning", word: "Can't read", icon: CircleAlert },
};

export function StateBadge({ state, count }: { state: ProofState; count?: number }) {
  const s = STATE[state];
  const Icon = s.icon;
  return (
    <Badge tone={s.tone}>
      <Icon aria-hidden /> {s.word}
      {count !== undefined && ` · ${count}`}
    </Badge>
  );
}

export function SampleBadge() {
  return (
    <Badge tone="warning">
      <FlaskConical aria-hidden /> Sample data
    </Badge>
  );
}

/** A horizontal bar for a 0..1 share, with the number beside it. */
export function Bar({ value, label, quiet }: { value: number; label: ReactNode; quiet?: boolean }) {
  const w = Math.max(0, Math.min(1, value));
  return (
    <div className="flex items-center gap-default">
      <div className="h-map-x2 flex-1 rx-sunken rx-radius-control overflow-hidden" role="presentation">
        <div className={cn("h-full", quiet ? "rx-bar-quiet" : "rx-bar")} style={{ width: `${w * 100}%` }} />
      </div>
      <span className="text-data font-data rx-fg rx-num text-right">{label}</span>
    </div>
  );
}

export function Quote({ children, from }: { children: ReactNode; from?: ReactNode }) {
  return (
    <figure className="flex flex-col gap-map-x1 border-l-2 rx-line-strong pl-default">
      <blockquote className="text-body">{children}</blockquote>
      {from && <figcaption className="text-caption rx-muted">{from}</figcaption>}
    </figure>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("rx-card p-container flex flex-col gap-default", className)}>
      {children}
    </div>
  );
}

/** A number tile on a sunken background (Figma 1.5 Run, 2.4 Benchmark). */
export function Stat({ value, label, note }: { value: ReactNode; label: ReactNode; note?: ReactNode }) {
  return (
    <div className="rx-sunken rx-radius-control px-default py-map-x3 flex flex-col gap-map-x1">
      <span className="text-title">{value}</span>
      <span className="text-caption rx-muted">{label}</span>
      {note && <span className="text-caption rx-muted">{note}</span>}
    </div>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="rx-link underline underline-offset-4">
      {children}
    </Link>
  );
}

/** A skill name that breaks only after its hyphens: "dlead-critique-notes" never splits mid-word. */
export function SkillName({ name }: { name: string }) {
  const parts = name.split(/(?<=-)/);
  return (
    <span className="rx-name">
      {parts.map((part, i) => (
        <Fragment key={i}>
          {part}
          {i < parts.length - 1 && <wbr />}
        </Fragment>
      ))}
    </span>
  );
}
