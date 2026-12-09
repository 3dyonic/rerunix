/**
 * Small parts the screens share, composed only from the design system's components and tokens.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, CircleAlert, CircleCheck, CircleDashed, Clock, FlaskConical, RefreshCw } from "lucide-react";
import { Badge } from "@ds/badge";
import { cn } from "@/design-system/src/lib/utils";
import { hue } from "@/lib/format";
import type { ProofState } from "@/src/api/schema";

export function PageHeader({
  eyebrow,
  title,
  lead,
  actions,
  back,
  art,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
  art?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-default">
      {back && (
        <Link href={back.href} className="inline-flex items-center gap-map-x2 text-label rx-link w-fit">
          <ArrowLeft className="size-[var(--size-icon)]" aria-hidden /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-group">
        <div className="flex flex-col gap-tight min-w-0 flex-1">
          {eyebrow && <p className="text-caption rx-muted">{eyebrow}</p>}
          <h1 className="text-title">{title}</h1>
          {lead && <div className="text-body rx-muted rx-measure">{lead}</div>}
          {actions && <div className="flex flex-wrap items-center gap-default pt-map-x2">{actions}</div>}
        </div>
        {art}
      </div>
    </header>
  );
}

export function Section({
  title,
  note,
  actions,
  children,
  className,
}: {
  title?: ReactNode;
  note?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex flex-col gap-default", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-end justify-between gap-default">
          <div className="flex flex-col gap-map-x1">
            {title && <h2 className="text-heading">{title}</h2>}
            {note && <p className="text-caption rx-muted rx-measure">{note}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

// Literal class names, so Tailwind finds them in the source.
const HUES = { 1: "rx-hue-1", 2: "rx-hue-2", 3: "rx-hue-3", 4: "rx-hue-4", 5: "rx-hue-5" } as const;

/** A favicon-style tile with the skill's first letter, coloured by name. */
export function SkillMark({ name, size = "default" }: { name: string; size?: "small" | "default" | "large" }) {
  return (
    <span
      aria-hidden
      className={cn(
        HUES[hue(name)],
        `inline-flex shrink-0 items-center justify-center rx-radius-control text-label`,
        size === "large"
          ? "size-[var(--size-control-default)] text-heading"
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
  "not-run": { tone: "neutral", word: "Not run", icon: CircleDashed },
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
    <div className={cn("rx-surface border rx-line rx-radius p-container flex flex-col gap-default", className)}>
      {children}
    </div>
  );
}

export function Stat({ value, label, note }: { value: ReactNode; label: ReactNode; note?: ReactNode }) {
  return (
    <div className="flex flex-col gap-map-x1">
      <span className="text-title font-data">{value}</span>
      <span className="text-label">{label}</span>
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
