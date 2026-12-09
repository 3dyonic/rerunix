import Link from "next/link";
import type { ReactNode } from "react";
import { Check, FlaskConical } from "lucide-react";
import { Badge } from "@ds/badge";
import { Input } from "@ds/input";
import { Skeleton } from "@ds/skeleton";
import { Button } from "@/components/ui/button";
import { overview, type Snapshot } from "@/src/core/data";
import { plural, tokensK } from "@/lib/format";
import { Logo } from "./Logo";
import { NavLink } from "./Nav";
import { ModeSwitch } from "./ModeSwitch";
import { MCP_TOOLS } from "@/src/mcp/tools";

/**
 * The frame every screen sits in, as drawn in Figma (1.3 Jobs · home): a toolbar across the top,
 * a 280px sidebar with search, Jobs and Skills, and the skill sources; screens below in cards.
 */
/** How many sources show before "N other sources". */
const TOP = 6;

export function Shell({ snap, port, mcp, children }: { snap: Snapshot; port: string; mcp: boolean; children: ReactNode }) {
  const ov = overview(snap);
  const top = [...snap.jobs].sort((a, b) => b.claims.length - a.claims.length || b.uses - a.uses)[0];
  return (
    <div className="min-h-dvh flex flex-col rx-canvas">
      <header className="rx-surface border-b rx-line flex flex-wrap items-center justify-between gap-default px-container py-map-x3 sticky top-0 z-10">
        <div className="flex flex-wrap items-center gap-group min-w-0">
          <Link href="/jobs" className="flex items-center gap-tight">
            <Logo size="small" />
            <span className="text-heading rx-serif rx-link">Rerunix</span>
          </Link>
          <p className="rx-chip rx-sunken text-caption font-data rx-muted truncate">
            {snap.repo} · localhost:{port}
          </p>
          <Link href="/mcp">
            {mcp ? (
              <Badge tone="success">
                <Check aria-hidden /> MCP connected
              </Badge>
            ) : (
              <Badge tone="neutral">MCP not set up</Badge>
            )}
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-default">
          {ov.counts.skills > 0 && (
            <p className="text-caption rx-muted">
              {plural(ov.counts.skills, "skill")} · {tokensK(ov.tokens)}
            </p>
          )}
          {top && (
            <Button asChild>
              <Link href="/skills?pick=test&jobs=some">
                <FlaskConical aria-hidden /> Test skill
              </Link>
            </Button>
          )}
          <ModeSwitch sample={snap.sample} />
        </div>
      </header>
      {snap.sample && (
        <div role="note" className="rx-warning-bg flex items-center gap-tight px-container py-map-x2 text-label">
          <FlaskConical className="size-[var(--size-icon)]" aria-hidden />
          Sample data. A made-up repo that shows every screen. Runs, scores and uses here are not real.
        </div>
      )}
      <div className="flex-1 grid rx-app">
        <aside className="rx-surface border-r rx-line flex flex-col gap-group p-container">
          <form action="/jobs" role="search">
            <Input name="q" type="search" placeholder="Search skills and jobs" aria-label="Search skills and jobs" />
          </form>
          <nav aria-label="Browse" className="flex flex-col gap-map-x1">
            <NavLink href="/jobs" count={ov.counts.jobs}>
              Jobs
            </NavLink>
            <NavLink href="/skills" count={ov.counts.skills}>
              Skills
            </NavLink>
            <NavLink href="/mcp" count={plural(MCP_TOOLS.length, "tool")}>
              MCP
            </NavLink>
          </nav>
          {ov.counts.skills > 0 && (
            <nav aria-label="Sources" className="flex flex-col gap-map-x1">
              <h2 className="px-map-x2 pb-map-x1">
                <Link href="/sources" className="rx-chapter hover:underline underline-offset-4">Sources</Link>
              </h2>
              {ov.sources.length > 0 && (
                <div className="flex flex-col gap-map-x1">
                  {ov.sources.slice(0, TOP).map((m) => (
                    <NavLink key={m.label} href={`/skills?origin=${encodeURIComponent(m.label)}`} count={m.count}>
                      {m.label}
                    </NavLink>
                  ))}
                  {ov.sources.length > TOP && (
                    <details className="group">
                      <summary className="text-body rx-muted px-map-x2 py-map-x1 cursor-pointer list-none flex justify-between hover:rx-highlight rx-radius-control">
                        <span className="group-open:hidden">{ov.sources.length - TOP} more sources</span>
                        <span className="hidden group-open:inline">Fewer</span>
                        <span className="text-caption group-open:hidden">{ov.sources.slice(TOP).reduce((n, m) => n + m.count, 0)}</span>
                      </summary>
                      <div className="flex flex-col gap-map-x1">
                        {ov.sources.slice(TOP).map((m) => (
                          <NavLink key={m.label} href={`/skills?origin=${encodeURIComponent(m.label)}`} count={m.count}>
                            {m.label}
                          </NavLink>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              )}
            </nav>
          )}
          {ov.counts.skills === 0 && (
            <div className="flex flex-col gap-map-x1" aria-hidden>
              <h2 className="rx-chapter px-map-x2 pb-map-x1">Sources</h2>
              {["w-3/4", "w-2/3", "w-1/2"].map((w) => (
                <div key={w} className="flex items-center justify-between gap-tight px-map-x2 rx-row">
                  <Skeleton className={`animate-none h-map-x3 ${w}`} />
                  <Skeleton className="animate-none h-map-x3 w-map-x6" />
                </div>
              ))}
            </div>
          )}
          <nav aria-label="More" className="flex flex-col gap-map-x1 mt-auto">
            <h2 className="text-label px-map-x2 pb-map-x1">More</h2>
            <NavLink href="/tests">Test runs</NavLink>
            <NavLink href="/impact">Impact</NavLink>
            <NavLink href="/create">Create a skill</NavLink>
            <NavLink href="/sources">Sources</NavLink>
            <NavLink href="/mcp">Local MCP</NavLink>
          </nav>
        </aside>
        <main className="flex flex-col gap-default px-container py-container w-full rx-page min-w-0">{children}</main>
      </div>
    </div>
  );
}
