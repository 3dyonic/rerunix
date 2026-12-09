import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { PageHeader, SkillMark, StateBadge } from "@/components/parts";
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
  return (
    <div className="flex flex-col gap-group">
      <PageHeader
        back={{ href: "/skills", label: "All skills" }}
        title={
          <span className="flex items-center gap-default">
            <SkillMark name={skill.name} /> {skill.name}
          </span>
        }
        eyebrow={
          <>
            by {skill.maker} · {skill.path}
            {skill.addedAt ? ` · added ${skill.addedAt}` : ""}
          </>
        }
        lead={skill.problem ?? skill.purpose}
        art={
          <div className="flex flex-col items-end gap-tight">
            <p className="flex flex-col items-end">
              <span className="text-title font-data">{skill.uses}</span>
              <span className="text-caption rx-muted">uses</span>
            </p>
            <StateBadge state={skill.state} />
            <span className="text-caption rx-muted">{tokensK(skill.tokens)} each load</span>
          </div>
        }
      />
      <SubNav
        label="Skill"
        items={[
          { href: base, label: `Jobs ${jobs.length}`, exact: true },
          { href: `${base}/benchmark`, label: "Benchmark" },
          { href: `${base}/promises`, label: "Promises" },
          { href: `${base}/use`, label: "Real use" },
          { href: `${base}/anatomy`, label: "Anatomy" },
          { href: `${base}/source`, label: "Source" },
        ]}
      />
      <div className="flex flex-col gap-group">{children}</div>
      <p className="sr-only">{plural(jobs.length, "job")}</p>
    </div>
  );
}
