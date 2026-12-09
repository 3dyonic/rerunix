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
    const mine = snap.skills.filter((sk) => originLabel(sk) === o.label);
    const first = mine[0]?.origin;
    const how = first ? HOW[first.how] : o.label === NOT_GROUPED ? HOW.none : HOW.author;
    const repo = first?.url?.replace(/^https?:\/\/(www\.)?(github\.com\/)?/, "").replace(/\.git$|\/$/g, "");
    const paths = new Set(mine.map((sk) => sk.origin?.path).filter(Boolean));
    const path = paths.size === 1 ? [...paths][0] : undefined;
    return { ...o, how, repo, path, line: [how, repo].filter(Boolean).join(" · ") };
  });
  // Several origins from one repo (packs) sit under one repo heading, so the rows don't read as copies.
  const groups: { repo?: string; items: typeof origins }[] = [];
  for (const o of origins) {
    const g = o.repo ? groups.find((x) => x.repo === o.repo) : undefined;
    if (g) g.items.push(o);
    else groups.push({ repo: o.repo, items: [o] });
  }
  return (
    <>
      <PageHeader
        eyebrow="Where your skills come from"
        title="Sources"
        lead="Each source is where a skill came from. Rerunix finds it from the manifest, plugin.json, a git remote or the folder. This repo is always scanned; add other folders on this machine to compare their skills on the same jobs."
        art="real-use"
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
            {groups.map((g) =>
              g.items.length === 1 ? (
                <OriginRow key={g.items[0].label} o={g.items[0]} sub={g.items[0].line} />
              ) : (
                <li key={g.repo} className="border-b rx-line last:border-b-0 py-tight">
                  <div className="flex items-center gap-default">
                    <span className="flex flex-col flex-1 min-w-0">
                      <span className="text-label">{g.repo}</span>
                      <span className="text-caption rx-muted">
                        {g.items.length} sources from one repo · {g.items[0].how}
                      </span>
                    </span>
                    <span className="text-caption rx-muted font-semibold whitespace-nowrap">
                      {g.items.reduce((n, o) => n + o.count, 0)} skills in all
                    </span>
                  </div>
                  <ul className="flex flex-col mt-tight pl-default border-l rx-line">
                    {g.items.map((o) => (
                      <OriginRow key={o.label} o={o} sub={o.path} />
                    ))}
                  </ul>
                </li>
              ),
            )}
          </ul>
        </section>
      )}
      {snap.skipped.length > 0 && (
        <section aria-label="Skipped folders" className="rx-card p-container flex flex-col gap-tight">
          <h2 className="text-heading">Folders the scan skipped</h2>
          <ul className="flex flex-col">
            {snap.skipped.map((k) => (
              <li key={k.path} className="border-b rx-line last:border-b-0 py-tight flex flex-col">
                <span className="text-label font-data break-all">{k.path}</span>
                <span className="text-caption rx-muted">{k.reason}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <SourcesManager sources={snap.sources} sample={snap.sample} />
    </>
  );
}

function OriginRow({ o, sub }: { o: { label: string; count: number }; sub?: string }) {
  return (
    <li className="border-b rx-line last:border-b-0">
      <Link href={`/skills?origin=${encodeURIComponent(o.label)}`} className="flex items-center gap-default py-tight rx-fg hover:rx-highlight">
        <span className="flex flex-col flex-1 min-w-0">
          <span className="text-label">{o.label}</span>
          {sub && <span className="text-caption font-data rx-muted truncate">{sub}</span>}
        </span>
        <span className="rx-chip rx-info-bg rx-link text-caption font-semibold">
          {o.count} {o.count === 1 ? "skill" : "skills"}
        </span>
      </Link>
    </li>
  );
}
