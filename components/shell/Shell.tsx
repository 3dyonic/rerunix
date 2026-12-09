import Link from "next/link";
import type { ReactNode } from "react";
import { FlaskConical } from "lucide-react";
import { overview, type Snapshot } from "@/src/core/data";
import { tokensK } from "@/lib/format";
import { Logo } from "./Logo";
import { NavLink } from "./Nav";
import { ModeSwitch } from "./ModeSwitch";

export function Shell({ snap, port, children }: { snap: Snapshot; port: string; children: ReactNode }) {
  const ov = overview(snap);
  return (
    <div className="min-h-dvh grid rx-app rx-canvas">
      <aside className="rx-surface border-r rx-line flex flex-col gap-group p-default sticky top-0 h-dvh overflow-y-auto">
        <Link href="/jobs" className="flex items-center gap-tight px-map-x2 pt-map-x2">
          <Logo />
          <span className="text-heading">Rerunix</span>
        </Link>
        <nav aria-label="Main" className="flex flex-col gap-map-x1">
          <NavLink href="/jobs" count={ov.counts.jobs}>
            Jobs
          </NavLink>
          <NavLink href="/skills" count={ov.counts.skills}>
            Skills
          </NavLink>
        </nav>
        {ov.makers.length > 0 && (
          <nav aria-label="Sources" className="flex flex-col gap-map-x1">
            <p className="text-caption rx-muted px-default">Sources</p>
            {snap.sources.map((s) => (
              <NavLink key={s.id} href={`/skills?source=${encodeURIComponent(s.id)}`} count={s.skillCount}>
                {s.label}
              </NavLink>
            ))}
          </nav>
        )}
        <nav aria-label="More" className="flex flex-col gap-map-x1 mt-auto">
          <NavLink href="/tests">Test runs</NavLink>
          <NavLink href="/impact">Impact</NavLink>
          <NavLink href="/create">Create a skill</NavLink>
          <NavLink href="/sources">Sources</NavLink>
          <NavLink href="/mcp">Local MCP</NavLink>
        </nav>
      </aside>
      <div className="flex flex-col min-w-0">
        <header className="rx-surface border-b rx-line flex flex-wrap items-center justify-between gap-default px-container rx-row py-map-x2">
          <p className="text-data font-data rx-muted truncate">
            {snap.repo} · localhost:{port}
            {ov.counts.skills > 0 && <> · {ov.counts.skills} skills · {tokensK(ov.tokens)}</>}
          </p>
          <ModeSwitch sample={snap.sample} />
        </header>
        {snap.sample && (
          <div role="note" className="rx-warning-bg flex items-center gap-tight px-container py-map-x2 text-label">
            <FlaskConical className="size-[var(--size-icon)]" aria-hidden />
            Sample data. A made-up repo that shows every screen. Runs, scores and uses here are not real.
          </div>
        )}
        <main className="flex flex-col gap-section px-container py-group w-full rx-page mx-auto">{children}</main>
      </div>
    </div>
  );
}
