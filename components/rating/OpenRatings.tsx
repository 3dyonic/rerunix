import Link from "next/link";
import { RatePair } from "@/components/rating/RatePair";
import { CopyButton } from "@/components/common/CopyButton";
import { Section } from "@/components/parts";
import { plural } from "@/lib/format";
import type { RatingPair } from "@/src/api/schema";
import { findSkill, type Snapshot } from "@/src/core/data";

/**
 * Rating, open on the page (Yonatan, Dec 9: "no click, all is open"). Every pair still waiting
 * for you, with its Met, Partly and Not met answers, right here: no list to open, no next button.
 */
export function OpenRatings({ snap, pairs, jobId, scoreHref }: { snap: Snapshot; pairs: RatingPair[]; jobId?: string; scoreHref?: string }) {
  const waiting = pairs.filter((p) => !p.done);
  const rated = pairs.length - waiting.length;
  if (pairs.length === 0) {
    if (snap.mode !== "real" || !jobId) return null;
    const command = `/mcp__rerunix__rate_job ${jobId}`;
    return (
      <Section
        title="Rate it yourself"
        note="Your Claude runs this job twice on a file in your repo, once with the skill and once in a fresh subagent with no skill. Both outputs land here, open for you to rate."
      >
        <div className="flex flex-wrap items-center gap-default rx-well">
          <code className="text-data font-data rx-link flex-1 min-w-0 break-all">{command}</code>
          <CopyButton text={command} />
        </div>
        <p className="text-caption rx-muted">
          Paste it in Claude Code with the Rerunix MCP added. <Link href="/mcp" className="rx-link underline underline-offset-4">How to add it</Link>
        </p>
      </Section>
    );
  }
  return (
    <section id="rate" aria-label="Needs your rating" className="flex flex-col gap-default scroll-mt-default">
      <div className="flex flex-wrap items-baseline justify-between gap-default">
        <h2 className="text-title">{waiting.length ? `${plural(waiting.length, "pair")} ${waiting.length === 1 ? "needs" : "need"} your rating` : "All rated"}</h2>
        <span className="text-caption rx-muted">
          {rated} of {pairs.length} rated{scoreHref && rated > 0 ? " · " : ""}
          {scoreHref && rated > 0 && (
            <Link href={scoreHref} className="rx-link underline underline-offset-4">
              See the general score
            </Link>
          )}
        </span>
      </div>
      {waiting.map((p) => {
        const skillName = findSkill(snap, p.skillId)?.name ?? p.skillId;
        return (
          <div key={`${p.jobId}-${p.id}`} className="flex flex-col gap-tight">
            <p className="rx-chapter">
              Pair {p.index} of {p.of} · {skillName} vs no skill · {p.file}
            </p>
            {p.run && (
              <p className="text-caption rx-muted">
                With the skill: {p.run.withSkill}. No skill: {p.run.noSkill}. As Claude reported it.
              </p>
            )}
            <RatePair pair={p} skillName={skillName} />
          </div>
        );
      })}
    </section>
  );
}
