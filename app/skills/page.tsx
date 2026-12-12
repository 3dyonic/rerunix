import type { Metadata } from "next";
import { Suspense } from "react";
import { Hero } from "@/components/common/Hero";
import { FilterBar } from "@/components/common/FilterBar";
import { Pager } from "@/components/common/Pager";
import { ScanCard } from "@/components/jobs/ScanCard";
import { RescanButton } from "@/components/jobs/RescanButton";
import { SkillCard } from "@/components/skills/SkillCard";
import { AddSkillField } from "@/components/common/AddSkillField";
import { PageHeader } from "@/components/parts";
import { NoMatches, type ActiveFilter } from "@/components/common/EmptyState";
import { getSnapshot } from "@/lib/server";
import { originLabel } from "@/src/core/data";
import { heldCountFor } from "@/src/core/anatomy-view";
import { ago, plural } from "@/lib/format";

export const metadata: Metadata = { title: "Skills" };

const PER_PAGE = 9;

export default async function SkillsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const snap = await getSnapshot();
  const q = await searchParams;
  if (snap.skills.length === 0) {
    return (
      <>
        <Hero
          title="Does your skill really do the job it needs to? What impact does it give?"
          line="Every job runs twice, with the skill and without it. The same scripts check both answers, so you see the difference, not a guess."
          image="scan-repo"
        />
        <ScanCard
          sources={snap.sources}
          sample={snap.sample}
          title="Scan your repo for skills"
          line="Rerunix looks for SKILL.md files in the folders below and lists the jobs each skill says it does."
        />
      </>
    );
  }
  const source = snap.sources.find((s) => s.id === q.source);
  const origins = [...new Set(snap.skills.map(originLabel))].sort((a, b) =>
    a.localeCompare(b),
  );
  let list = snap.skills.filter(
    (s) =>
      (!q.source || s.sourceId === q.source) &&
      (!q.origin || originLabel(s) === q.origin) &&
      (!q.state || s.state === q.state) &&
      (!q.jobs ||
        (q.jobs === "shared"
          ? s.jobIds.some(
              (id) =>
                (snap.jobs.find((j) => j.id === id)?.claims.length ?? 0) > 1,
            )
          : q.jobs === "some"
            ? s.jobIds.length > 0
            : s.jobIds.length === 0)),
  );
  list = [...list].sort((a, b) =>
    q.sort === "title"
      ? a.name.localeCompare(b.name)
      : q.sort === "tokens"
        ? b.tokens - a.tokens
        : b.uses - a.uses,
  );
  const picking = q.pick === "test";
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Number(q.page) || 1));
  const shown = list.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const pool = snap.skills.filter(
    (s) =>
      (!q.source || s.sourceId === q.source) &&
      (!q.origin || originLabel(s) === q.origin),
  );
  const count = (st: string) => pool.filter((s) => s.state === st).length;
  const noJob = pool.filter((s) => s.jobIds.length === 0 && !s.problem).length;
  const cantRead = count("cant-read");
  const qs = (p: number) => {
    const u = new URLSearchParams(
      Object.entries(q).filter((e): e is [string, string] => !!e[1]),
    );
    u.set("page", String(p));
    return `/skills?${u}`;
  };
  const STATE_LABEL: Record<string, string> = {
    proven: "Proven",
    "needs-rating": "Needs your rating",
    changed: "Changed since proof",
    "not-run": "Not run",
    "cant-read": "Can't read",
  };
  const JOBS_LABEL: Record<string, string> = { some: "Has jobs", shared: "Shared", none: "None" };
  const active: ActiveFilter[] = [
    q.origin && { key: "origin", label: "Source", value: q.origin },
    source && { key: "source", label: "Folder", value: source.label },
    q.state && { key: "state", label: "State", value: STATE_LABEL[q.state] ?? q.state },
    q.jobs && { key: "jobs", label: "Jobs", value: JOBS_LABEL[q.jobs] ?? q.jobs },
  ].filter((f): f is ActiveFilter => !!f);
  return (
    <>
      <PageHeader
        title={
          picking
            ? "Choose a skill to test"
            : q.origin
              ? `Skills from ${q.origin}`
              : source
                ? `Skills from ${source.label}`
                : "Skills in this repo"
        }
        lead={
          picking ? (
            <>
              {plural(pool.filter((s) => s.jobIds.length > 0).length, "skill")}{" "}
              name a job to test. Test runs each job with the skill and without
              it, then shows the difference.
            </>
          ) : (
            <>
              {plural(pool.length, "skill")} · {count("proven")} proven to help
              · {count("changed")} changed since proof · {count("not-run")} not
              run yet{noJob ? ` · ${noJob} names no job` : ""}
              {cantRead ? ` · ${cantRead} can't be read` : ""}
            </>
          )
        }
        eyebrow={<>Last scan {ago(snap.lastScan)}</>}
        actions={
          picking ? undefined : (
            <div className="flex flex-wrap items-center gap-default w-full rx-measure">
              <div className="flex-1 min-w-0">
                <AddSkillField note={false} />
              </div>
              <RescanButton variant="ghost" disabled={snap.sample} />
            </div>
          )
        }
        art="skills"
      />
      <section className="flex flex-col gap-default pt-map-x2">
        <Suspense>
          <FilterBar
            count={`Showing ${shown.length} of ${list.length || snap.skills.length}`}
            filters={[
              {
                key: "origin",
                label: "Source",
                options: [
                  { value: "", label: "All" },
                  ...origins.map((o) => ({ value: o, label: o })),
                ],
              },
              {
                key: "state",
                label: "State",
                options: [
                  { value: "", label: "All" },
                  { value: "proven", label: "Proven" },
                  { value: "needs-rating", label: "Needs your rating" },
                  { value: "changed", label: "Changed since proof" },
                  { value: "not-run", label: "Not run" },
                  { value: "cant-read", label: "Can't read" },
                ],
              },
              {
                key: "jobs",
                label: "Jobs",
                options: [
                  { value: "", label: "Any" },
                  { value: "some", label: "Has jobs" },
                  { value: "shared", label: "Shared" },
                  { value: "none", label: "None" },
                ],
              },
            ]}
            sort={{
              key: "sort",
              label: "Sort",
              options: [
                { value: "", label: "Most used" },
                { value: "tokens", label: "Most tokens" },
                { value: "title", label: "A to Z" },
              ],
            }}
          />
        </Suspense>
        {shown.length === 0 ? (
          <NoMatches noun="skills" total={snap.skills.length} base="/skills" query={q} active={active} keep={picking ? ["pick"] : []} />
        ) : (
          <div className="grid gap-default rx-cards auto-rows-fr">
            {shown.map((s) => (
              <SkillCard
                key={s.id}
                skill={s}
                jobs={snap.jobs}
                sample={snap.sample}
                held={heldCountFor(snap, s.id)}
              />
            ))}
          </div>
        )}
        <Pager
          page={page}
          pages={pages}
          href={qs}
          total={list.length}
          shown={[
            (page - 1) * PER_PAGE + 1,
            (page - 1) * PER_PAGE + shown.length,
          ]}
          noun="skills"
        />
      </section>
    </>
  );
}
