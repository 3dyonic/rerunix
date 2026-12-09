import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Hero } from "@/components/common/Hero";
import { FilterBar } from "@/components/common/FilterBar";
import { Pager } from "@/components/common/Pager";
import { ScanCard } from "@/components/jobs/ScanCard";
import { RescanButton } from "@/components/jobs/RescanButton";
import { SkillCard } from "@/components/skills/SkillCard";
import { PageHeader } from "@/components/parts";
import { getSnapshot } from "@/lib/server";
import { ago, plural } from "@/lib/format";

export const metadata: Metadata = { title: "Skills" };

const PER_PAGE = 9;

export default async function SkillsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const snap = await getSnapshot();
  const q = await searchParams;
  if (snap.skills.length === 0) {
    return (
      <>
        <Hero
          title="Does your skill really do the job it needs to? What impact does it give?"
          line="Every job runs twice, with the skill and without it. The same scripts check both answers, so you see the difference, not a guess."
        />
        <ScanCard sources={snap.sources} sample={snap.sample} />
      </>
    );
  }
  const source = snap.sources.find((s) => s.id === q.source);
  let list = snap.skills.filter((s) => (!q.source || s.sourceId === q.source) && (!q.state || s.state === q.state));
  list = [...list].sort((a, b) => (q.sort === "title" ? a.name.localeCompare(b.name) : q.sort === "tokens" ? b.tokens - a.tokens : b.uses - a.uses));
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Number(q.page) || 1));
  const shown = list.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const count = (st: string) => snap.skills.filter((s) => s.state === st).length;
  const noJob = snap.skills.filter((s) => s.jobIds.length === 0 && !s.problem).length;
  const cantRead = count("cant-read");
  const qs = (p: number) => {
    const u = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1]));
    u.set("page", String(p));
    return `/skills?${u}`;
  };
  return (
    <>
      <PageHeader
        title={source ? `Skills from ${source.label}` : "Skills in this repo"}
        lead={
          <>
            {plural(snap.skills.length, "skill")} · {count("proven")} proven to help · {count("changed")} changed since proof ·{" "}
            {count("not-run")} not run yet{noJob ? ` · ${noJob} names no job` : ""}
            {cantRead ? ` · ${cantRead} can't be read` : ""}
          </>
        }
        actions={
          <>
            <RescanButton disabled={snap.sample} />
            <Button variant="ghost" asChild>
              <Link href="/sources">Add skills</Link>
            </Button>
            <span className="text-caption rx-muted">Last scan {ago(snap.lastScan)}</span>
          </>
        }
      />
      <section className="flex flex-col gap-default">
        <Suspense>
          <FilterBar
            count={`Showing ${shown.length} of ${list.length}`}
            filters={[
              { key: "source", label: "Source", options: [{ value: "", label: "All sources" }, ...snap.sources.map((s) => ({ value: s.id, label: s.label }))] },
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
              { key: "sort", label: "Sort", options: [{ value: "", label: "Most used" }, { value: "tokens", label: "Most tokens" }, { value: "title", label: "A to Z" }] },
            ]}
          />
        </Suspense>
        {shown.length === 0 ? (
          <p className="text-body rx-muted">No skills match these filters.</p>
        ) : (
          <div className="grid gap-default rx-cards auto-rows-fr">
            {shown.map((s) => (
              <SkillCard key={s.id} skill={s} jobs={snap.jobs} />
            ))}
          </div>
        )}
        <Pager page={page} pages={pages} href={qs} total={list.length} shown={[(page - 1) * PER_PAGE + 1, (page - 1) * PER_PAGE + shown.length]} noun="skills" />
      </section>
    </>
  );
}
