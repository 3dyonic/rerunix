import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Category, SkillMark, StateBadge, Uses } from "@/components/parts";
import { SubNav } from "@/components/common/SubNav";
import { getSnapshot } from "@/lib/server";
import { plural, tokensK } from "@/lib/format";
import { findSkill, jobsForSkill } from "@/src/core/data";

export default async function SkillLayout({ params, children }: { params: Promise<{ id: string }>; children: ReactNode }) {
  const { id } = await params;
  const snap = await getSnapshot();
  const skill = findSkill(snap, id);
  if (!skill) notFound();
  const jobs = jobsForSkill(snap, id);
  const base = `/skills/${skill.id}`;
  const category = snap.jobs.find((j) => jobs.some((x) => x.id === j.id))?.category;
  return (
    <div className="flex flex-col gap-default">
      <Link href="/skills" className="inline-flex items-center gap-map-x1 text-label rx-fg w-fit py-map-x2">
        <ArrowLeft className="size-[var(--size-icon)]" aria-hidden /> All skills
      </Link>
      <header className="rx-surface border rx-line rx-radius p-container flex flex-col gap-default">
        <div className="flex items-start gap-default">
          <SkillMark name={skill.name} size="large" />
          <div className="flex flex-col gap-map-x1 min-w-0 flex-1">
            {category && <Category name={category} />}
            <h1 className="text-display">{skill.name}</h1>
            <p className="text-caption rx-muted">
              by {skill.maker} · {skill.path}
              {skill.addedAt ? ` · added ${skill.addedAt}` : ""} · {tokensK(skill.tokens)} each load
            </p>
            <p className="text-body rx-muted rx-measure">{skill.problem ?? skill.purpose}</p>
          </div>
          <div className="flex flex-col items-end gap-tight">
            <Uses n={skill.uses} />
            <StateBadge state={skill.state} />
          </div>
        </div>
        <SubNav
          label="Skill"
          items={[
            { href: base, label: "Jobs", count: jobs.length, exact: true },
            { href: `${base}/benchmark`, label: "Benchmark" },
            { href: `${base}/promises`, label: "Promises" },
            { href: `${base}/use`, label: "Real use" },
            { href: `${base}/anatomy`, label: "Anatomy" },
            { href: `${base}/source`, label: "Source" },
          ]}
        />
      </header>
      <div className="flex flex-col gap-default">{children}</div>
      <p className="sr-only">{plural(jobs.length, "job")}</p>
    </div>
  );
}
