import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/common/CopyButton";
import { NotYet } from "@/components/common/NotYet";
import { StateChip } from "@/components/observe/parts";
import { PageHeader } from "@/components/parts";
import { Waiting } from "@/components/test/Waiting";
import { cn } from "@/design-system/src/lib/utils";
import { getSnapshot, mcpConfigured } from "@/lib/server";
import { plural } from "@/lib/format";
import { findLoop, findSkill } from "@/src/core/data";

const SHOWN = 6;
const ADD = "claude mcp add rerunix -- npx rerunix mcp";

/** Figma "Audit proposals", 235:822 (RER-91): the main button opens one page with three stacked steps. */
export default async function TestPage({ searchParams }: { searchParams: Promise<{ job?: string; all?: string }> }) {
  const q = await searchParams;
  const snap = await getSnapshot();
  // Jobs more than one skill claims come first: they are the ones worth comparing.
  const jobs = [...snap.jobs].sort((a, b) => b.claims.length - a.claims.length || a.title.localeCompare(b.title));
  if (jobs.length === 0) {
    return (
      <NotYet title="No job to test yet" art="waiting" action={<Button asChild><Link href="/scan">Scan this repo</Link></Button>}>
        A test needs a job that at least one skill says it does. Scan your skills first, then come back.
      </NotYet>
    );
  }
  const job = jobs.find((j) => j.id === q.job) ?? jobs[0];
  const shown = q.all ? jobs : jobs.slice(0, SHOWN);
  const list = shown.some((j) => j.id === job.id) ? shown : [job, ...shown.slice(0, SHOWN - 1)];
  const names = job.claims.map((c) => findSkill(snap, c.skillId)?.name ?? c.skillId);
  const connected = snap.sample || mcpConfigured();
  const prompt = `/mcp__rerunix__rate_job ${job.id}`;
  const pairs = findLoop(snap, job.id)?.pairs ?? [];
  const waiting = pairs.filter((p) => !p.done).length;
  const sides = names.length + 1;
  return (
    <>
      <PageHeader eyebrow="Test a skill" title="Pick a job. Claude runs it twice. You give the stars." />
      <Step n={1} title="Pick a job">
        <ul className="flex flex-col gap-tight">
          {list.map((j) => {
            const on = j.id === job.id;
            return (
              <li key={j.id}>
                <Link
                  href={`/test?job=${encodeURIComponent(j.id)}${q.all ? "&all=1" : ""}`}
                  aria-current={on ? "true" : undefined}
                  className={cn("border rx-radius-control px-default py-map-x2 flex flex-wrap items-center gap-tight", on ? "rx-selected rx-line-selected" : "rx-surface rx-line hover:rx-highlight")}
                >
                  <span className={cn("rx-dot", !on && "rx-dot-open")} aria-hidden />
                  <span className="text-label rx-fg flex-1 min-w-0">{j.title}</span>
                  <span className="text-data font-data rx-muted">
                    {plural(j.claims.length, "skill")}: {j.claims.map((c) => findSkill(snap, c.skillId)?.name ?? c.skillId).join(", ")}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="text-caption rx-muted">
          Jobs that more than one skill claims come first.{" "}
          {!q.all && jobs.length > list.length && (
            <Link href={`/test?job=${encodeURIComponent(job.id)}&all=1`} className="rx-link underline underline-offset-4">
              Show all {jobs.length} jobs
            </Link>
          )}
        </p>
      </Step>
      <Step n={2} title="Connect Claude" aside={<StateChip tone={connected ? "followed" : "none"}>{connected ? "Connected" : "Not connected yet"}</StateChip>}>
        <p className="text-caption rx-muted">{connected ? "Already done in this repo. Shown here in case you need it again." : "Run this once in your repo, then come back."}</p>
        <div className="flex flex-wrap items-center gap-default rx-well">
          <code className="text-data font-data flex-1 min-w-0 break-all">{ADD}</code>
          <CopyButton text={ADD} />
        </div>
      </Step>
      <Step n={3} title="Paste this in Claude Code">
        <div className="flex flex-wrap items-center gap-default rx-well">
          <code className="text-data font-data rx-link flex-1 min-w-0 break-all">{prompt}</code>
          <CopyButton text={prompt} label="Copy prompt" />
        </div>
        <p className="text-caption rx-muted">
          Claude runs the job with {names.join(", with ")} and with no skill. It saves the {plural(sides, "answer")} on the job page. No model
          gives a score.
        </p>
      </Step>
      <section aria-label="After the prompt" className="rx-card p-container flex flex-col gap-default">
        <p className="rx-chapter">After the prompt</p>
        {waiting > 0 ? (
          <div className="rx-selected rx-radius-box p-default flex flex-wrap items-center justify-between gap-default">
            <div className="flex flex-col">
              <h2 className="text-heading">
                {plural(waiting, "answer")} {waiting === 1 ? "is" : "are"} waiting for your stars
              </h2>
              <p className="text-body rx-muted">
                {job.title} · {names.join(", ")} and no skill
              </p>
            </div>
            <Button asChild>
              <Link href={`/jobs/${job.id}#rate`}>Rate now</Link>
            </Button>
          </div>
        ) : pairs.length > 0 ? (
          <div className="rx-sunken rx-radius-box p-default flex flex-wrap items-center justify-between gap-default">
            <div className="flex flex-col">
              <h2 className="text-heading">All {plural(pairs.length, "answer")} rated</h2>
              <p className="text-body rx-muted">Paste the prompt again to run the job on another file.</p>
            </div>
            <Button asChild variant="secondary">
              <Link href={`/jobs/${job.id}`}>See the job</Link>
            </Button>
          </div>
        ) : (
          <div className="rx-sunken rx-radius-box p-default flex flex-wrap items-center justify-between gap-default">
            <div className="flex flex-col">
              <h2 className="text-heading">Waiting for Claude</h2>
              <p className="text-body rx-muted">This page updates when the first answer arrives. You can leave it open.</p>
            </div>
            <StateChip tone="skipped">0 answers yet</StateChip>
            {snap.mode === "real" && <Waiting />}
          </div>
        )}
      </section>
    </>
  );
}

function Step({ n, title, aside, children }: { n: number; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={`Step ${n}: ${title}`} className="rx-card p-container flex flex-col gap-default">
      <div className="flex flex-wrap items-center gap-tight">
        <span className="rx-chip rx-info-bg rx-link text-caption font-semibold" aria-hidden>
          {n}
        </span>
        <h2 className="text-heading flex-1">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
