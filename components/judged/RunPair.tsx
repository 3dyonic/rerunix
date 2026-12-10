"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Textarea } from "@ds/textarea";
import { Label } from "@ds/label";
import { NativeSelect, NativeSelectOption } from "@ds/native-select";
import { Button } from "@/components/ui/button";
import type { StageJob, StagePlan } from "@/src/core/stage";

const STATE: Record<StageJob["runs"][number]["state"], string> = { waiting: "Waiting", running: "Running", judged: "Judged", failed: "Did not finish" };

/**
 * Runs the skill's task with the skill and without it, on the person's own Claude Code. Nothing starts until the
 * person has seen the estimate and confirmed it.
 */
export function RunPair({ skillId, prompt: first, running }: { skillId: string; prompt: string; running?: StageJob | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState(first);
  const [runs, setRuns] = useState("1");
  const [plan, setPlan] = useState<StagePlan | null>(null);
  const [job, setJob] = useState<StageJob | null>(running ?? null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/api/skills/${encodeURIComponent(skillId)}/stage`;

  useEffect(() => {
    if (!job || job.finishedAt) return;
    const t = setInterval(async () => {
      const r = await fetch(`${base}/${encodeURIComponent(job.id)}`).then((x) => x.json()).catch(() => null);
      if (!r?.data?.job) return;
      setJob(r.data.job);
      if (r.data.job.finishedAt) router.refresh();
    }, 3000);
    return () => clearInterval(t);
  }, [job, base, router]);

  async function estimate() {
    setBusy(true);
    setError("");
    const r = await fetch(`${base}?${new URLSearchParams({ prompt, runs })}`).then((x) => x.json()).catch(() => null);
    setBusy(false);
    if (!r?.data) return setError(r?.message ?? "Rerunix could not make the estimate.");
    setPlan(r.data.plan);
    if (r.data.running) setJob(r.data.running);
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
    setOpen(false);
    setJob(r.data.job);
  }

  if (job) {
    const left = job.runs.filter((r) => r.state === "waiting" || r.state === "running").length;
    return (
      <div className="flex flex-col gap-tight" aria-live="polite">
        <p className="text-body">
          {job.finishedAt ? "The runs are done and judged." : `Running: ${left} of ${job.runs.length} runs left.`} Task: “{job.prompt}”
        </p>
        <ul className="flex flex-col gap-map-x1">
          {job.runs.map((r) => (
            <li key={`${r.side}-${r.k}`} className="text-caption">
              {r.side === "with" ? "With the skill" : "Without the skill"}, run {r.k}: {STATE[r.state]}
              {r.state === "judged" && (r.fair ? "" : r.side === "with" ? ". The skill did not load, so this run does not count" : ". The skill loaded anyway, so this run does not count")}
              {r.usd !== undefined && `. Cost $${r.usd.toFixed(2)}`}
              {r.why && `. ${r.why}`}
            </li>
          ))}
        </ul>
        {job.finishedAt && (
          <div>
            <Button variant="secondary" onClick={() => setJob(null)}>
              Run again
            </Button>
          </div>
        )}
      </div>
    );
  }

  if (!open)
    return (
      <div>
        <Button onClick={() => setOpen(true)}>Run with and without the skill</Button>
      </div>
    );

  return (
    <div className="flex flex-col gap-default">
      <div className="flex flex-col gap-map-x1">
        <Label htmlFor="run-task">The task Claude gets in each run</Label>
        <Textarea id="run-task" value={prompt} onChange={(e) => (setPrompt(e.target.value), setPlan(null))} rows={2} />
      </div>
      <div className="flex flex-col gap-map-x1">
        <Label htmlFor="run-count">Runs on each side</Label>
        <NativeSelect id="run-count" value={runs} onChange={(e) => (setRuns(e.target.value), setPlan(null))}>
          {["1", "2", "3"].map((n) => (
            <NativeSelectOption key={n} value={n}>
              {n}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {!plan ? (
        <div className="flex gap-tight">
          <Button disabled={busy || !prompt.trim()} onClick={estimate}>
            Show the estimate
          </Button>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-tight border rx-line rx-radius-box p-default">
          <p className="text-body">
            This starts {plan.total} Claude Code runs on your own account: {plan.runs} with the skill and {plan.runs} without it, each in a new empty
            folder on this machine. They spend tokens on your plan.
          </p>
          <p className="text-body">
            {plan.perRun
              ? `Earlier runs of this skill cost about $${plan.perRun.usd.toFixed(2)} and ${plan.perRun.tokens.toLocaleString("en-US")} tokens each (average of ${plan.perRun.from}), so about $${(plan.perRun.usd * plan.total).toFixed(2)} in all.`
              : "No earlier run of this skill reported its cost, so Rerunix can't estimate it yet. Each run reports its cost when it ends."}
          </p>
          <p className="text-caption rx-muted">Each run may use: {plan.allowed.join(", ")}. Claude Code refuses any other tool.</p>
          {plan.files.length > 0 && <p className="text-caption rx-muted">Copied into every run, because the skill&apos;s steps name them: {plan.files.join(", ")}.</p>}
          {plan.missing.map((m) => (
            <p key={m.path} className="text-caption rx-muted">
              Line {m.n} names {m.path}, which is not in this repo, so that step can&apos;t work in a run.
            </p>
          ))}
          <div className="flex gap-tight">
            <Button disabled={busy} onClick={confirm}>
              Confirm and run {plan.total} runs
            </Button>
            <Button variant="ghost" onClick={() => setPlan(null)}>
              Back
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p className="text-body" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
