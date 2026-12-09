import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { PageHeader, Panel, Section, SkillMark, StateBadge } from "@/components/parts";
import { JobCard } from "@/components/jobs/JobCard";
import { RescanButton } from "@/components/jobs/RescanButton";
import { getSnapshot } from "@/lib/server";
import { ago, plural } from "@/lib/format";

export const metadata: Metadata = { title: "Scan results" };

/** 1.2 Scan results: what the scan read, the jobs it found, and what it could not read. */
export default async function ScanPage() {
  const snap = await getSnapshot();
  if (!snap.lastScan && snap.skills.length === 0) redirect("/jobs");

  const read = snap.skills.filter((s) => s.state !== "cant-read");
  const unread = snap.skills.filter((s) => s.state === "cant-read");
  const shared = snap.jobs.filter((j) => j.claims.length > 1);
  const noJobs = read.filter((s) => s.jobIds.length === 0);
  const jobs = [...snap.jobs].sort((a, b) => b.claims.length - a.claims.length || b.uses - a.uses).slice(0, 6);

  return (
    <>
      <PageHeader
        eyebrow={`Scan finished ${snap.lastScan ? ago(snap.lastScan) : ""} · ${plural(read.length, "skill")} read`}
        title={`We found ${plural(snap.jobs.length, "job")} in your skills`}
        lead={`Each job comes from a line in a skill's description. ${shared.length} ${shared.length === 1 ? "job is" : "jobs are"} claimed by more than one skill, so you can compare them. Jobs claimed by the most skills come first.`}
        actions={
          <>
            <Button asChild>
              <Link href="/jobs">Show my jobs</Link>
            </Button>
            <RescanButton variant="secondary" />
          </>
        }
      />

      {jobs.length > 0 && (
        <div className="grid gap-default rx-cards auto-rows-fr">
          {jobs.map((j) => (
            <JobCard key={j.id} job={j} skills={snap.skills} />
          ))}
        </div>
      )}
      {snap.jobs.length > jobs.length && (
        <p className="text-caption rx-muted">
          Showing {jobs.length} of {plural(snap.jobs.length, "job")}.{" "}
          <Link href="/jobs" className="rx-fg underline underline-offset-4">
            See all jobs
          </Link>
        </p>
      )}

      <Section title="Skills read" note="Where each skill lives and how many jobs it claims.">
        <ul className="flex flex-col gap-tight">
          {read.map((s) => (
            <li key={s.id} className="flex items-center gap-default rx-row border-b rx-line">
              <SkillMark name={s.name} size="small" />
              <Link href={`/skills/${s.id}`} className="text-label rx-fg">
                {s.name}
              </Link>
              <span className="text-data font-data rx-muted truncate flex-1">{s.path}</span>
              <span className="text-caption rx-muted">{s.jobIds.length ? plural(s.jobIds.length, "job") : "No jobs found"}</span>
            </li>
          ))}
        </ul>
        {noJobs.length > 0 && (
          <p className="text-caption rx-muted rx-measure">
            A skill with no jobs has no “Use for” or “Use when” line Rerunix can read. It still shows under Skills.
          </p>
        )}
      </Section>

      {unread.length > 0 && (
        <Section title="Skills Rerunix can't read" note="Fix the front matter in these files, then scan again. Rerunix changes nothing in them.">
          <ul className="flex flex-col gap-tight">
            {unread.map((s) => (
              <li key={s.id}>
                <Panel className="flex flex-col gap-map-x1">
                  <div className="flex items-center gap-tight">
                    <span className="text-label">{s.name}</span>
                    <StateBadge state="cant-read" />
                  </div>
                  <span className="text-data font-data rx-muted">{s.path}</span>
                  {s.problem && <p className="text-body">{s.problem}</p>}
                </Panel>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
