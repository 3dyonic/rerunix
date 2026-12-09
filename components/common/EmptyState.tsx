import type { ReactNode } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Art } from "@/components/parts";

/**
 * Every empty, no-results, not-yet and error state: a pixel unicorn, a headline, the reason,
 * and what to do next. Never a bare line of text.
 */
export function EmptyState({
  art = "waiting",
  title,
  children,
  actions,
  as: Heading = "h2",
  bare,
}: {
  /** An illustration name: no-results, waiting, problem, or any screen art. */
  art?: string;
  title: ReactNode;
  /** The reason, in one or two sentences. */
  children?: ReactNode;
  /** The next step: a primary button first, then quieter ones. */
  actions?: ReactNode;
  as?: "h1" | "h2";
  /** No card of its own, inside a card that already has one. */
  bare?: boolean;
}) {
  return (
    <section className={`${bare ? "" : "rx-card p-container "}@container`} data-empty-state>
      {/* Stacked, art on top and small, in a narrow card; side by side only when there is room. */}
      <div className="flex flex-col items-start gap-default @xl:flex-row @xl:items-center @xl:gap-group">
        <span className="rx-art-fit">
          <Art src={art} />
        </span>
        <div className="flex flex-col gap-default w-full min-w-0 rx-measure @xl:flex-1">
          <Heading className="text-title">{title}</Heading>
          {children && <div className="text-body rx-muted">{children}</div>}
          {actions && <div className="flex flex-wrap items-center gap-tight">{actions}</div>}
        </div>
      </div>
    </section>
  );
}

export interface ActiveFilter {
  key: string;
  label: string;
  value: string;
}

/** A list filtered down to nothing: names the filters, clears them all or one at a time. */
export function NoMatches({
  noun,
  total,
  base,
  query,
  active,
  keep = [],
}: {
  noun: string;
  total: number;
  base: string;
  query: Record<string, string | undefined>;
  active: ActiveFilter[];
  /** Query keys that are part of the screen, not filters (such as the test picker). */
  keep?: string[];
}) {
  const href = (drop: string[]) => {
    const u = new URLSearchParams(
      Object.entries(query).filter((e): e is [string, string] => !!e[1] && e[0] !== "page" && !drop.includes(e[0])),
    );
    const s = u.toString();
    return s ? `${base}?${s}` : base;
  };
  const all = active.map((f) => f.key).filter((k) => !keep.includes(k));
  const said = active.map((f) => `${f.label} is ${f.value}`);
  return (
    <EmptyState
      art="no-results"
      title={`No ${noun} match these filters`}
      actions={
        <>
          <Button asChild>
            <Link href={href(all)}>Clear filters</Link>
          </Button>
          {active.map((f) => (
            <Link
              key={f.key}
              href={href([f.key])}
              aria-label={`Remove ${f.label}: ${f.value}`}
              className="rx-chip rx-info-bg rx-link text-caption font-semibold hover:underline underline-offset-4"
            >
              {f.label}: {f.value}
              <X className="size-[var(--size-icon)]" aria-hidden />
            </Link>
          ))}
        </>
      }
    >
      {said.length ? `${said.join(" and ")}.` : "These filters"} None of the {total} {noun} fit. Remove a filter below, or clear them all.
    </EmptyState>
  );
}
