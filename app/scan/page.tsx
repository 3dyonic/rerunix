import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { PageHeader, Panel, Section, SkillMark, StateBadge, Stat } from "@/components/parts";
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
  const name = (id: string) => snap.skills.find((s) => s.id === id)?.name ?? id;

  return (
    <>
      <PageHeader
        eyebrow={snap.lastScan ? `Scan finished ${ago(snap.lastScan)}` : "Scan results"}
        title={`${plural(read.length, "skill")} read, ${plural(snap.jobs.length, "job")} found`}
        lead="Each job is a line where a skill says what it is for. Jobs that more than one skill claims are shown once, so you can compare those skills on the same job later."
        actions={
          <>
            <Button asChild>
              <Link href="/jobs">See your jobs</Link>
            </Button>
            <RescanButton variant="secondary" />
          </>
        }
      />

      <div className="grid gap-group rx-stats">
        <Stat value={read.length} label="Skills read" />
        <Stat value={snap.jobs.length} label="Jobs found" />
        <Stat value={shared.length} label="Shared jobs" note="Compare these first" />
        <Stat value={unread.length} label="Can't read" note={unread.length ? "Fix the front matter" : "None"} />
      </div>

      {shared.length > 0 && (
        <Section title="Jobs that several skills claim" note="One job, more than one skill. These are the ones worth comparing.">
          <ul className="flex flex-col gap-tight">
            {shared.map((j) => (
              <li key={j.id}>
                <Panel className="flex flex-col gap-tight">
                  <Link href={`/jobs/${j.id}`} className="text-heading rx-link w-fit">
                    {j.title}
                  </Link>
                  <ul className="flex flex-col gap-map-x1">
                    {j.claims.map((c) => (
                      <li key={c.skillId} className="flex items-start gap-tight text-body">
                        <SkillMark name={name(c.skillId)} size="small" />
                        <span className="text-label">{name(c.skillId)}</span>
                        <span className="rx-muted">“{c.quote}”</span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Skills read" note="Where each skill lives and how many jobs it claims.">
        <ul className="flex flex-col gap-tight">
          {read.map((s) => (
            <li key={s.id} className="flex items-center gap-default rx-row border-b rx-line">
              <SkillMark name={s.name} />
              <Link href={`/skills/${s.id}`} className="text-label rx-link">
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
