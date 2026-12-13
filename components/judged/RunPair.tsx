"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Textarea } from "@ds/textarea";
import { Label } from "@ds/label";
import { Button } from "@/components/ui/button";
import { StateChip, type Tone } from "@/components/observe/parts";
import type { StageJob, StagePlan } from "@/src/core/stage";
import { CLEAN_WITHOUT } from "@/src/core/clean";

const STATE: Record<StageJob["runs"][number]["state"], { word: string; tone: Tone }> = {
  waiting: { word: "Waiting", tone: "says" },
  running: { word: "Running", tone: "says" },
  judged: { word: "Judged", tone: "followed" },
  failed: { word: "Did not finish", tone: "broken" },
};

/**
 * The with and without slot. At rest it shows what the judged runs say (children) and one button. Pressed, it asks
 * for the task, then shows what the runs will cost, and starts nothing until the person confirms.
 */
export function RunPair({
  skillId,
  prompt: first,
  running,
  again,
  children,
}: {
  skillId: string;
  prompt: string;
  running?: StageJob | null;
  /** Judged runs exist: the button runs the comparison again, so it is not the main action of the slot. */
  again: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState(first);
  const [runs, setRuns] = useState(1);
  const [plan, setPlan] = useState<StagePlan | null>(null);
  const [job, setJob] = useState<StageJob | null>(running ?? null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/api/skills/${encodeURIComponent(skillId)}/stage`;

  useEffect(() => {
    if (!job) return;
    const t = setInterval(async () => {
      const r = await fetch(`${base}/${encodeURIComponent(job.id)}`).then((x) => x.json()).catch(() => null);
      const next: StageJob | undefined = r?.data?.job;
      if (!next) return;
      if (next.finishedAt) {
        // The slot goes back to rest, which now shows the judged runs.
        setJob(null);
        setOpen(false);
        router.refresh();
      } else setJob(next);
    }, 3000);
    return () => clearInterval(t);
  }, [job, base, router]);

  // Any change to the task or the run count drops the estimate: it was for the old ones.
  const edit = (f: () => void) => {
    f();
    setPlan(null);
    setError("");
  };

  async function estimate() {
    setBusy(true);
    setError("");
    const r = await fetch(`${base}?${new URLSearchParams({ prompt, runs: String(runs) })}`).then((x) => x.json()).catch(() => null);
    setBusy(false);
    if (!r?.data) return setError(r?.message ?? "Rerunix could not work out the cost.");
    if (r.data.running) return setJob(r.data.running);
    setPlan(r.data.plan);
  }

  async function confirm() {
    if (!plan) return;
    setBusy(true);
    setError("");
    const r = await fetch(base, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: plan.prompt, runs: plan.runs, total: plan.total, confirm: true }) })
      .then((x) => x.json())
      .catch(() => null);
    setBusy(false);
    if (!r?.data?.job) return setError(r?.message ?? "The runs did not start.");
    setPlan(null);
    setJob(r.data.job);
  }

  const alert = error && (
    <p className="text-body" role="alert">
      {error}
    </p>
  );

  // 4 · Running
  if (job) {
    const left = job.runs.filter((r) => r.state === "waiting" || r.state === "running").length;
    return (
      <div className="flex flex-col gap-tight" aria-live="polite">
        <h3 className="text-heading">
          Running: {left} of {job.runs.length} runs left
        </h3>
        <p className="text-body rx-muted rx-measure">You can leave this page. The runs keep going and the slot fills in when they are judged.</p>
        <ul className="flex flex-col gap-tight">
          {job.runs.map((r) => (
            <li key={`${r.side}-${r.k}`} className="border rx-line rx-radius-box p-default flex flex-wrap items-center gap-default rx-surface">
              <span className="text-data font-data rx-muted rx-observe-where">{r.side === "with" ? "With" : "Without"}</span>
              <span className="text-caption flex-1">
                Run {r.k}
                {r.state === "judged" && (r.fair ? " · judged from its own log" : ` · not a fair run, so it does not count: ${r.unfair ?? (r.side === "with" ? "the skill did not load." : "the skill reached it.")}`)}
                {r.tokens !== undefined && ` · about ${r.tokens.toLocaleString("en-US")} tokens`}
                {r.why && ` · ${r.why}`}
              </span>
              <StateChip tone={STATE[r.state].tone}>{STATE[r.state].word}</StateChip>
            </li>
          ))}
        </ul>
        <p className="text-caption rx-muted rx-measure">{CLEAN_WITHOUT}</p>
      </div>
    );
  }

  // 3 · Confirm
  if (plan)
    return (
      <div className="flex flex-col gap-tight">
        <h3 className="text-heading">This starts {plan.total} runs on your account</h3>
        <p className="text-body rx-muted rx-measure">
          {plan.runs} with the skill and {plan.runs} without it.{" "}
          {plan.perRun
            ? `Earlier runs of this skill used about ${plan.perRun.tokens.toLocaleString("en-US")} tokens each, so about ${(plan.perRun.tokens * plan.total).toLocaleString("en-US")} tokens in all, on your own Claude plan.`
            : "No earlier run of this skill reported its tokens, so Rerunix can't say yet. Each run reports its tokens when it ends."}{" "}
          Nothing has started yet.
        </p>
        <p className="text-caption rx-muted rx-measure">
          Each run may use {plan.allowed.join(", ")}.{plan.files.length > 0 && ` Copied into every run: ${plan.files.join(", ")}.`}
          {plan.missing.map((m) => ` Line ${m.n} names ${m.path}, which is not in this repo, so that step can't work in a run.`).join("")}
        </p>
        <div>
          <Button disabled={busy} onClick={confirm}>
            Confirm and run {plan.total} runs
          </Button>
        </div>
        {alert}
      </div>
    );

  // 2 · The task
  if (open)
    return (
      <div className="flex flex-col gap-tight">
        <h3 className="text-heading">What should Claude do in each run?</h3>
        <p className="text-body rx-muted rx-measure">Give a task this skill is for. Each run starts in a new empty folder: one with the skill, one without it.</p>
        <div className="flex flex-col gap-map-x1">
          <Label htmlFor="run-task">The task Claude gets in each run</Label>
          <Textarea id="run-task" value={prompt} onChange={(e) => edit(() => setPrompt(e.target.value))} rows={2} />
        </div>
        <div className="flex flex-wrap items-center gap-tight" role="group" aria-label="Runs on each side">
          <span className="text-caption rx-muted">Runs on each side</span>
          {[1, 2, 3].map((n) => (
            <Button key={n} size="compact" variant={n === runs ? "secondary" : "ghost"} aria-pressed={n === runs} onClick={() => edit(() => setRuns(n))}>
              {n}
            </Button>
          ))}
        </div>
        <div>
          <Button size="compact" variant="secondary" disabled={busy || !prompt.trim()} onClick={estimate}>
            Show the cost
          </Button>
        </div>
        {alert}
      </div>
    );

  // 1 · Before any run, or 5 · Judged
  return (
    <div className="flex flex-col gap-tight">
      {children}
      <div>
        {again ? (
          <Button variant="secondary" onClick={() => setOpen(true)}>
            Run again
          </Button>
        ) : (
          <Button size="large" onClick={() => setOpen(true)}>
            Run compare
          </Button>
        )}
      </div>
    </div>
  );
}
