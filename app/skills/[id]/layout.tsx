import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Art, SkillName, StateBadge } from "@/components/parts";
import { SubNav } from "@/components/common/SubNav";
import { ContinueInClaude } from "@/components/common/ContinueInClaude";
import { getSnapshot } from "@/lib/server";
import { plural, tokensK } from "@/lib/format";
import { findSkill, jobsForSkill, originLabel } from "@/src/core/data";

export default async function SkillLayout({
  params,
  children,
}: {
  params: Promise<{ id: string }>;
  children: ReactNode;
}) {
  const { id } = await params;
  const snap = await getSnapshot();
  const skill = findSkill(snap, id);
  if (!skill) notFound();
  const jobs = jobsForSkill(snap, id);
  const base = `/skills/${skill.id}`;
  return (
    <div className="flex flex-col gap-default">
      <Link
        href="/skills"
        className="inline-flex items-center gap-map-x1 text-label rx-link w-fit py-map-x2"
      >
        <ArrowLeft className="size-[var(--size-icon)]" aria-hidden /> All skills
      </Link>
      <header className="rx-card p-container flex flex-wrap items-center justify-between gap-group">
        <div className="flex flex-col gap-tight min-w-0 flex-1">
          <p className="rx-chapter">
            {originLabel(skill)} · {skill.path}
            {skill.addedAt ? ` · added ${skill.addedAt}` : ""}
          </p>
          <h1 className="text-display">
            <SkillName name={skill.name} />
          </h1>
          <p className="text-body rx-muted rx-measure">
            {skill.problem ?? skill.purpose} {plural(skill.uses, "use")} ·{" "}
            {tokensK(skill.tokens)} each load.
          </p>
          <div className="flex flex-wrap items-center gap-default pt-map-x2">
            <SubNav
              label="Skill"
              items={[
                { href: base, label: "Jobs", count: jobs.length, exact: true },
                { href: `${base}/benchmark`, label: "Benchmark" },
                { href: `${base}/promises`, label: "Promises" },
                { href: `${base}/use`, label: "Real use" },
                { href: `${base}/anatomy`, label: "Anatomy" },
                { href: `${base}/source`, label: "SKILL.md" },
              ]}
            />
            <StateBadge state={skill.state} />
            <ContinueInClaude ask={`Check my skill ${skill.name} (${skill.id}) with Rerunix: is it written so Claude can use it, and can I rely on it?`} />
          </div>
        </div>
        <Art src="skill-page" />
      </header>
      <div className="flex flex-col gap-default">{children}</div>
      <p className="sr-only">{plural(jobs.length, "job")}</p>
    </div>
  );
}
