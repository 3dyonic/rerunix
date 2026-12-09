"use client";
import { useEffect, useRef, useState } from "react";
import { CircleCheck } from "lucide-react";
import { Progress } from "@ds/progress";
import { inkFor } from "@/components/parts";
import { cn } from "@/design-system/src/lib/utils";

/** What the page knows about a scan so far, built from the server's events. */
export interface ScanView {
  total: number;
  read: number;
  jobs: number;
  sources: Map<string, number>;
  recent: { name: string; origin: string | null; jobs: number; key: number }[];
  done: null | { skills: number; jobs: number; shared: number };
}

export const emptyView = (): ScanView => ({ total: 0, read: 0, jobs: 0, sources: new Map(), recent: [], done: null });

/** The scan as it happens: skills read, a bar, sources filling in and the latest skills read. */
export function ScanProgress({ view, folder, scroll }: { view: ScanView; folder: string; scroll?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (scroll) ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [scroll]);
  const pct = view.total ? Math.round((view.read / view.total) * 100) : 0;
  const sources = [...view.sources].sort((a, b) => b[1] - a[1]);
  const top = sources.slice(0, 6);
  const rest = sources.slice(6).reduce((n, [, c]) => n + c, 0);
  const max = top[0]?.[1] ?? 1;
  return (
    <section ref={ref} aria-live="polite" className="rx-surface border rx-line rx-radius p-container flex flex-col gap-default rx-rise">
      <div className="flex flex-wrap items-center justify-between gap-default">
        <div className="flex flex-col gap-default min-w-0 flex-1">
          <p className="text-caption rx-muted">
            {view.done ? "Scan done" : "Scanning"} · <span className="font-data">{folder}</span>
          </p>
          <p className="flex items-baseline gap-tight">
            <span className="text-display tabular-nums">{view.read}</span>
            <span className="text-heading rx-muted">of {view.total || "…"} skills read</span>
          </p>
          <Progress value={pct} aria-label="Scan progress" />
          <p className="flex flex-wrap gap-default text-body">
            <span>
              <span className="text-heading tabular-nums">{view.jobs}</span> <span className="rx-muted">jobs found</span>
            </span>
            <span>
              <span className="text-heading tabular-nums">{sources.length}</span> <span className="rx-muted">sources</span>
            </span>
          </p>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- local art, same as Art */}
        <img src="/illustrations/scan-repo.png" alt="" className={cn("rx-art h-auto shrink-0", !view.done && "rx-float")} />
      </div>
      <div className="grid gap-default rx-scan-grid">
        <div className="flex flex-col gap-tight">
          <div className="flex items-baseline justify-between">
            <h3 className="text-label">Sources</h3>
            <span className="text-caption rx-muted tabular-nums">{sources.length} found</span>
          </div>
          <ul className="flex flex-col gap-map-x1">
            {top.map(([label, count]) => (
              <li key={label} className="flex flex-col gap-map-x1 rx-rise">
                <div className="flex items-baseline justify-between gap-tight">
                  <span className="text-body truncate">{label}</span>
                  <span className="text-data tabular-nums">{count}</span>
                </div>
                <div className={cn("h-map-x1 rx-sunken rx-radius-control overflow-hidden", inkFor(label))}>
                  <div className="h-full bg-current rx-grow" style={{ width: `${(count / max) * 100}%` }} />
                </div>
              </li>
            ))}
            {rest > 0 && (
              <li className="text-caption rx-muted tabular-nums">
                + {sources.length - top.length} more sources · {rest} skills
              </li>
            )}
          </ul>
        </div>
        <div className="flex flex-col gap-tight min-w-0">
          <div className="flex items-baseline justify-between">
            <h3 className="text-label">Just read</h3>
          </div>
          <ul className="flex flex-col border rx-line rx-radius-control overflow-hidden">
            {view.recent.map((r, i) => (
              <li
                key={r.key}
                className={cn("flex items-center justify-between gap-tight px-default rx-row border-b last:border-b-0 rx-line", i > 0 && "rx-muted")}
              >
                <span className="text-body font-data truncate">{r.name}</span>
                <span className="text-caption shrink-0">{r.jobs === 1 ? "1 job" : `${r.jobs} jobs`}</span>
              </li>
            ))}
            {view.recent.length === 0 && <li className="px-default rx-row flex items-center text-body rx-muted">Looking for SKILL.md files…</li>}
          </ul>
        </div>
      </div>
      {view.done && (
        <p className="flex items-center gap-tight text-body rx-rise">
          <CircleCheck className="size-[var(--size-icon)] rx-success" aria-hidden />
          {view.done.jobs} jobs found in {view.done.skills} skills. {view.done.shared} are claimed by more than one skill. Opening the results…
        </p>
      )}
    </section>
  );
}

/**
 * Plays the server's events onto the view. Events are applied a few per frame so the scan reads
 * as it happens even when the files are read in under a second; every number shown is real.
 */
export function useScanPlayer() {
  const [view, setView] = useState<ScanView>(emptyView);
  const queue = useRef<Record<string, unknown>[]>([]);
  const raf = useRef<number | null>(null);
  const key = useRef(0);
  const total = useRef(0);
  const last = useRef(0);
  // About two seconds from the first skill to the last, whatever the repo's size.
  const PLAY_MS = 2000;
  const tick = (now: number) => {
    const n = Math.max(total.current, queue.current.length, 1);
    const gap = Math.max(0, PLAY_MS / n);
    if (now - last.current >= gap) {
      const take = Math.max(1, Math.round((now - last.current) / Math.max(gap, 1)));
      last.current = now;
      const batch = queue.current.splice(0, gap === 0 ? queue.current.length : Math.min(take, Math.ceil(n / 60)));
      for (const e of batch) if (e.type === "start") total.current = Number(e.total) || 0;
      if (batch.length) {
        setView((v) => {
          let next = { ...v, sources: new Map(v.sources), recent: [...v.recent] };
          for (const e of batch) next = apply(next, e, () => ++key.current);
          return next;
        });
      }
    }
    raf.current = queue.current.length ? requestAnimationFrame(tick) : null;
  };
  const push = (e: Record<string, unknown>) => {
    queue.current.push(e);
    if (raf.current === null) raf.current = requestAnimationFrame(tick);
  };
  useEffect(() => () => void (raf.current !== null && cancelAnimationFrame(raf.current)), []);
  return { view, push, reset: () => { total.current = 0; last.current = 0; setView(emptyView()); } };
}

function apply(v: ScanView, e: Record<string, unknown>, nextKey: () => number): ScanView {
  if (e.type === "start") return { ...v, total: Number(e.total) };
  if (e.type === "skill") {
    const origin = (e.origin as string | null) ?? "Grouping…";
    v.sources.set(origin, (v.sources.get(origin) ?? 0) + 1);
    v.recent = [{ name: String(e.name), origin: e.origin as string | null, jobs: Number(e.jobs), key: nextKey() }, ...v.recent].slice(0, 5);
    return { ...v, read: Number(e.read), total: Number(e.total), jobs: Number(e.jobsSoFar) };
  }
  if (e.type === "done") {
    const sources = new Map((e.sources as { label: string; count: number }[]).map((s) => [s.label, s.count]));
    return { ...v, read: Number(e.skills) || v.read, total: Math.max(v.total, Number(e.skills)), sources, done: { skills: Number(e.skills), jobs: Number(e.jobs), shared: Number(e.shared) } };
  }
  return v;
}

/** Starts a streaming scan and plays it; calls onDone a moment after the last step is shown. */
export function useStreamingScan(onDone: () => void) {
  const { view, push, reset } = useScanPlayer();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const finished = useRef(false);
  useEffect(() => {
    if (!running || !view.done || finished.current) return;
    finished.current = true;
    const t = setTimeout(onDone, 1400);
    return () => clearTimeout(t);
  }, [running, view.done, onDone]);
  const run = async () => {
    reset();
    finished.current = false;
    setError(null);
    setRunning(true);
    try {
      const res = await fetch("/api/scan?stream=1", { method: "POST" });
      if (!res.ok || !res.body) throw new Error();
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const l of lines) {
          if (!l.trim()) continue;
          const e = JSON.parse(l) as Record<string, unknown>;
          if (e.type === "error") throw new Error();
          push(e);
        }
      }
    } catch {
      setRunning(false);
      setError("The scan stopped before it finished. Check that the folders exist, then scan again.");
    }
  };
  return { view, running, error, run };
}
