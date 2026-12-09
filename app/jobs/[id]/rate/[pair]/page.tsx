import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/parts";
import { RatePair } from "@/components/rating/RatePair";
import { getSnapshot } from "@/lib/server";
import { findJob, findLoop, findSkill } from "@/src/core/data";

export const metadata: Metadata = { title: "Rate skill vs no skill" };

export default async function RatePairPage({ params }: { params: Promise<{ id: string; pair: string }> }) {
  const { id, pair: pairId } = await params;
  const snap = await getSnapshot();
  const job = findJob(snap, id);
  const loop = findLoop(snap, id);
  const pair = loop?.pairs.find((p) => p.id === pairId);
  if (!job || !loop || !pair) notFound();
  const skillName = findSkill(snap, pair.skillId)?.name ?? pair.skillId;
  const nextPair = loop.pairs.find((p) => !p.done && p.id !== pair.id);
  const nextHref = nextPair ? `/jobs/${id}/rate/${nextPair.id}` : `/jobs/${id}/score`;
  return (
    <>
      <PageHeader
        back={{ href: `/jobs/${id}/rate`, label: "All pairs" }}
        eyebrow={`Job · ${job.title} · pair ${pair.index} of ${pair.of}: ${pair.file}`}
        title={`Rate ${skillName} against no skill`}
        lead="Same file, same prompt. Left: Claude with the skill. Right: Claude with no skill. Our script results stay hidden until you finish."
        art="rate.png"
      />
      <RatePair key={pair.id} pair={pair} skillName={skillName} nextHref={nextHref} />
    </>
  );
}
