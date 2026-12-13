import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Hero } from "@/components/common/Hero";
import { FilterBar } from "@/components/common/FilterBar";
import { Pager } from "@/components/common/Pager";
import { OneSkillJobs, SharedJobCard, groupedBySkill } from "@/components/jobs/JobList";
import { ScanCard } from "@/components/jobs/ScanCard";
import { AddSkillField } from "@/components/common/AddSkillField";
import { NoMatches, type ActiveFilter } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/parts";
import { RescanButton } from "@/components/jobs/RescanButton";
import { getSnapshot } from "@/lib/server";
import { skillsWithNoJob } from "@/src/core/data";
import { ago, plural } from "@/lib/format";
import type { Job } from "@/src/api/schema";

export const metadata: Metadata = { title: "Jobs" };

// Shared jobs are full cards and single-skill jobs are rows, so a page holds more than six.
const PER_PAGE = 20;
const STATES: Record<string, string> = {
  "needs-rating": "Needs your rating",
  proven: "Proven",
  changed: "Changed since proof",
  "not-run": "Not run",
};

export default async function JobsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const snap = await getSnapshot();
  const q = await searchParams;

  if (snap.skills.length === 0) {
    return (
      <>
        <Hero
          title="What can your skills get done? And which one does each job best?"
          line="Jobs come from your skills. Rerunix reads each SKILL.md, lists the jobs it says it does, and runs every job with each skill and without one. Load your skills first."
          image="load-skills"
        />
        {snap.lastScan && (
          <p role="status" className="text-body rx-measure">
            The last scan ({ago(snap.lastScan)}) found no SKILL.md files. Add the folder your skills live in, then scan again.
          </p>
        )}
        <ScanCard sources={snap.sources} sample={snap.sample} />
      </>
    );
  }

  const categories = [...new Set(snap.jobs.map((j) => j.category))].sort();
  let list: Job[] = snap.jobs.filter(
    (j) =>
      (!q.category || j.category === q.category) &&
      (!q.state || j.state === q.state) &&
      (!q.skills || (q.skills === "shared" ? j.claims.length > 1 : j.claims.length === 1)) &&
      (!q.q || j.title.toLowerCase().includes(q.q.toLowerCase()) || j.claims.some((c) => c.skillId.includes(q.q!.toLowerCase()))),
  );
  const sort = q.sort ?? "uses";
  list = [...list].sort((a, b) =>
    sort === "claims"
      ? b.claims.length - a.claims.length
      : sort === "title"
        ? a.title.localeCompare(b.title)
        : b.uses - a.uses || b.claims.length - a.claims.length,
  );
  // Jobs that two or more skills claim come first; the rest follow, each skill's jobs together.
  list = [...list.filter((j) => j.claims.length > 1), ...groupedBySkill(list.filter((j) => j.claims.length <= 1))];
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Number(q.page) || 1));
  const shown = list.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const shownShared = shown.filter((j) => j.claims.length > 1);
  const shownOne = shown.filter((j) => j.claims.length <= 1);
  // How many single-skill jobs each skill has in the whole filtered list, so a group split over two pages still counts right.
  const oneTotals: Record<string, number> = {};
  for (const j of list) if (j.claims.length === 1) oneTotals[j.claims[0].skillId] = (oneTotals[j.claims[0].skillId] ?? 0) + 1;
  const listShared = list.filter((j) => j.claims.length > 1).length;
  const shared = snap.jobs.filter((j) => j.claims.length > 1).length;
  const proven = snap.jobs.filter((j) => j.state === "proven").length;
  // Coverage: a skill that names no job can't be compared or tested, so say how many do.
  const naming = snap.skills.filter((s) => s.jobIds.length > 0).length;
  const noJob = skillsWithNoJob(snap);
  const qs = (p: number) => {
    const u = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1]));
    u.set("page", String(p));
    return `/jobs?${u}`;
  };

  const active: ActiveFilter[] = [
    q.q && { key: "q", label: "Search", value: `“${q.q}”` },
    q.category && { key: "category", label: "Source", value: q.category },
    q.state && { key: "state", label: "State", value: (STATES as Record<string, string>)[q.state] ?? q.state },
    q.skills && { key: "skills", label: "Skills", value: q.skills === "shared" ? "2 or more" : "1" },
  ].filter((f): f is ActiveFilter => !!f);
  // Jobs with pairs waiting for your rating get a banner above the list.
  const waiting = snap.jobs.filter((j) => j.pendingRatings > 0);
  const pairsWaiting = waiting.reduce((n, j) => n + j.pendingRatings, 0);
  return (
    <>
      <PageHeader
        title={q.q ? `Jobs matching “${q.q}”` : "Jobs in this repo"}
        eyebrow={<>Last scan {ago(snap.lastScan)}</>}
        lead={
          <>
            {plural(snap.jobs.length, "job")} · {naming} of {plural(snap.skills.length, "skill")} {naming === 1 ? "names" : "name"} a job ·{" "}
            {shared} claimed by more than one skill · {proven} proven
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-default w-full rx-measure">
            <div className="flex-1 min-w-0">
              <AddSkillField note={false} />
            </div>
            <RescanButton variant="ghost" disabled={snap.sample} />
          </div>
        }
        art="jobs"
      />
      {waiting.length > 0 && (
        <section aria-label="Needs your rating" className="rx-info-bg rx-radius-box p-container flex flex-wrap items-center gap-default">
          <span className="text-label flex items-center gap-map-x1 whitespace-nowrap">
            <PencilLine aria-hidden className="size-[var(--size-icon)]" /> Needs your rating
          </span>
          <p className="text-body flex-1 min-w-0">
            {plural(waiting.length, "job")} {waiting.length === 1 ? "is" : "are"} waiting for you: {plural(pairsWaiting, "pair")}. Until then {waiting.length === 1 ? "its verdict says" : "their verdicts say"} “waiting for your rating”.
          </p>
          <Button asChild>
            <Link href={`/jobs/${waiting[0].id}#rate`}>Rate now</Link>
          </Button>
        </section>
      )}
      <section className="flex flex-col gap-default pt-map-x2">
        <Suspense>
          <FilterBar
            count={`Showing ${shown.length} of ${list.length || snap.jobs.length}`}
            filters={[
              { key: "category", label: "Source", options: [{ value: "", label: "All" }, ...categories.map((c) => ({ value: c, label: c }))] },
              { key: "state", label: "State", options: [{ value: "", label: "All" }, ...Object.entries(STATES).map(([value, label]) => ({ value, label }))] },
              { key: "skills", label: "Skills", options: [{ value: "", label: "Any" }, { value: "shared", label: "2 or more" }, { value: "one", label: "1" }] },
            ]}
            sort={{ key: "sort", label: "Sort", options: [{ value: "", label: "Most used" }, { value: "claims", label: "Most skills" }, { value: "title", label: "A to Z" }] }}
          />
        </Suspense>
        {shown.length === 0 ? (
          <NoMatches noun="jobs" total={snap.jobs.length} base="/jobs" query={q} active={active} />
        ) : (
          <>
            {shownShared.length > 0 && (
              <section aria-labelledby="jobs-shared" className="flex flex-col gap-tight">
                <h2 id="jobs-shared" className="rx-group-label">
                  Claimed by more than one skill · {listShared}
                </h2>
                {shownShared.map((j) => (
                  <SharedJobCard key={j.id} job={j} skills={snap.skills} />
                ))}
              </section>
            )}
            {shownOne.length > 0 && (
              <section aria-labelledby="jobs-one" className="flex flex-col gap-tight">
                <h2 id="jobs-one" className="rx-group-label">
                  One skill each · {list.length - listShared}
                </h2>
                <OneSkillJobs jobs={shownOne} skills={snap.skills} totals={oneTotals} />
              </section>
            )}
          </>
        )}
        <Pager page={page} pages={pages} href={qs} total={list.length} shown={[(page - 1) * PER_PAGE + 1, (page - 1) * PER_PAGE + shown.length]} noun="jobs" />
      </section>
      {noJob.length > 0 && active.length === 0 && (
        <section aria-labelledby="jobs-none" className="flex flex-col gap-tight">
          <h2 id="jobs-none" className="rx-group-label">
            No job found yet · {noJob.length}
          </h2>
          <ul className="flex flex-col gap-tight">
            {noJob.map((n) => (
              <li key={n.skillId} className="rx-card p-container flex flex-col gap-map-x1">
                <Link href={`/skills/${n.skillId}`} className="text-label rx-fg">
                  {n.name}
                </Link>
                <p className="text-caption rx-muted">{n.why}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
