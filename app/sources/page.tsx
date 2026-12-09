import type { Metadata } from "next";
import { PageHeader } from "@/components/parts";
import { RescanButton } from "@/components/jobs/RescanButton";
import { SourcesManager } from "@/components/sources/SourcesManager";
import { getSnapshot } from "@/lib/server";
import { ago } from "@/lib/format";

export const metadata: Metadata = { title: "Sources" };

export default async function Sources() {
  const snap = await getSnapshot();
  return (
    <>
      <PageHeader
        title="Where Rerunix looks for skills"
        lead="This repo is always scanned. Add other folders on this machine to compare their skills on the same jobs. A source is where a skill came from; it never changes how a job is judged."
        actions={
          <>
            <RescanButton disabled={snap.sample} variant="secondary" />
            <span className="text-caption rx-muted">Last scan {ago(snap.lastScan)}</span>
          </>
        }
      />
      <SourcesManager sources={snap.sources} sample={snap.sample} />
    </>
  );
}
