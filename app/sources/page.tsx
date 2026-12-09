import type { Metadata } from "next";
import { PageHeader } from "@/components/parts";
import { RescanButton } from "@/components/jobs/RescanButton";
import { SourcesManager } from "@/components/sources/SourcesManager";
import Link from "next/link";
import { getSnapshot } from "@/lib/server";
import { NOT_GROUPED, overview, originLabel } from "@/src/core/data";
import type { Skill } from "@/src/api/schema";
import { ago } from "@/lib/format";

export const metadata: Metadata = { title: "Sources" };

/** How Rerunix found each origin, in words a reader can check. */
const HOW: Record<NonNullable<Skill["origin"]>["how"], string> = {
  manifest: "SKILLS-SOURCES.md",
  plugin: "plugin.json",
  submodule: "git remote",
  "front-matter": "front matter source URL",
  parent: "skill with sub-skills",
  folder: "pack folder",
  author: "author in front matter",
  prefix: "shared name prefix",
  none: "no source found",
};

export default async function Sources() {
  const snap = await getSnapshot();
  const origins = overview(snap).sources.map((o) => {
    const first = snap.skills.find((sk) => originLabel(sk) === o.label)?.origin;
    const how = first ? HOW[first.how] : o.label === NOT_GROUPED ? HOW.none : HOW.author;
    return { ...o, line: [how, first?.url?.replace(/^https?:\/\/(www\.)?(github\.com\/)?/, "")].filter(Boolean).join(" · ") };
  });
  return (
    <>
      <PageHeader
        eyebrow="Where your skills come from"
        title="Sources"
        lead="Each source is where a skill came from. Rerunix finds it from the manifest, plugin.json, a git remote or the folder. This repo is always scanned; add other folders on this machine to compare their skills on the same jobs."
        art="real-use.webp"
        actions={
          <>
            <RescanButton disabled={snap.sample} variant="ghost" />
            <span className="text-caption rx-muted">Last scan {ago(snap.lastScan)}</span>
          </>
        }
      />
      {origins.length > 0 && (
        <section aria-label="Origins" className="rx-card p-container">
          <ul className="flex flex-col">
            {origins.map((o) => (
              <li key={o.label} className="border-b rx-line last:border-b-0">
                <Link href={`/skills?origin=${encodeURIComponent(o.label)}`} className="flex items-center gap-default py-tight rx-fg hover:rx-highlight">
                  <span className="flex flex-col flex-1 min-w-0">
                    <span className="text-label">{o.label}</span>
                    <span className="text-caption font-data rx-muted truncate">{o.line}</span>
                  </span>
                  <span className="rx-chip rx-info-bg rx-link text-caption font-semibold">{o.count} {o.count === 1 ? "skill" : "skills"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <SourcesManager sources={snap.sources} sample={snap.sample} />
    </>
  );
}
