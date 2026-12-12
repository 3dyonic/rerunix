import Link from "next/link";
import { CircleCheck, Minus, RefreshCw } from "lucide-react";
import { Badge } from "@ds/badge";
import { Section, SkillMark, SkillName } from "@/components/parts";
import { cn } from "@/design-system/src/lib/utils";
import type { JobRanking } from "@/src/core/ranking";
import { liftLine, verdictWords, type JobVerdict, type RankChange } from "@/src/core/job-verdict";

const TONE = {
  best: { box: "rx-success-bg rx-success-line", chip: "success", word: "Proven", icon: CircleCheck },
  changed: { box: "rx-warning-bg rx-warning-line", chip: "warning", word: "Changed since proof", icon: RefreshCw },
  "not-enough": { box: "rx-info-bg rx-info-line", chip: "neutral", word: "Not checked", icon: Minus },
} as const;

function VerdictBanner({ verdict, name, action }: { verdict: JobVerdict; name: (id: string) => string; action: { href: string; label: string } | { text: string } }) {
  const t = TONE[verdict.state];
  const Icon = t.icon;
  const { headline, why } = verdictWords(verdict, name);
  return (
    <div role="status" className={cn("rx-radius border-2 px-container py-default flex flex-col gap-tight", t.box)}>
      <div className="flex flex-wrap items-center gap-default">
        <Badge tone={t.chip}>
          <Icon aria-hidden /> {t.word}
        </Badge>
        <p className="text-heading rx-fg">{headline}</p>
      </div>
      <p className="text-body rx-fg">{why}</p>
      {"href" in action ? (
        <Link href={action.href} className="text-caption rx-link underline underline-offset-4 w-fit">
          {action.label}
        </Link>
      ) : (
        <p className="text-caption rx-muted">{action.text}</p>
      )}
    </div>
  );
}

export function JobRankingView({
  ranking,
  verdict,
  changes,
  name,
}: {
  ranking: JobRanking;
  verdict: JobVerdict;
  changes: RankChange[];
  name: (skillId: string) => string;
}) {
  const action =
    verdict.state === "best"
      ? { href: `/skills/${verdict.picks[0].skillId}/benchmark`, label: "See the lines behind this rank" }
      : verdict.state === "changed"
        ? { href: `/skills/${verdict.changed[0].rank.skillId}/benchmark`, label: "See what changed" }
        : { text: verdict.claims < 2 ? "Add a skill in Claude, then prove both on the same input." : "Prove the skills in Claude on the same input. The ranking shows here." };
  const notRanked = ranking.state === "ranked" ? ranking.notRanked : ranking.missing;
  return (
    <Section title="Which skill does this job best?" note="Staged runs only, fair runs only. Each skill is scored by its own checks, against its own run without it, on the same input.">
      <VerdictBanner verdict={verdict} name={name} action={action} />
      {ranking.state === "ranked" && (
        <>
          <p className="text-caption rx-muted">Same input for all: {ranking.prompt ? `"${ranking.prompt}"` : ranking.task}</p>
          <ol className="flex flex-col gap-group">
            {ranking.ranks.map((r) => {
              const c = changes.find((x) => x.skillId === r.skillId);
              return (
                <li key={r.skillId} className="flex items-start gap-default">
                  <span className="text-label rx-muted rx-num w-map-x4 pt-map-x1">{r.rank}.</span>
                  <SkillMark name={name(r.skillId)} size="small" />
                  <div className="flex flex-col gap-map-x1 min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-tight">
                      <Link href={`/skills/${r.skillId}`} className="text-body rx-fg hover:underline underline-offset-4">
                        <SkillName name={name(r.skillId)} />
                      </Link>
                      {c?.changed ? (
                        <Badge tone="warning">
                          <RefreshCw aria-hidden /> Changed since proof
                        </Badge>
                      ) : r.rank === 1 && verdict.state === "best" ? (
                        <Badge tone="success">
                          <CircleCheck aria-hidden /> Best pick
                        </Badge>
                      ) : null}
                    </span>
                    <span className="text-caption rx-muted">{liftLine(r)}</span>
                    <span className="text-caption rx-muted">
                      Lines held in every run: {r.linesHeld.held} of {r.linesHeld.of}
                      {c?.changed && c.files?.length ? ` · changed since proof: ${c.files.join(", ")}` : ""}
                      {c && c.changed === null ? ` · changed since proof: not checked. ${c.notChecked}` : ""}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
      {notRanked.length > 0 && (
        <ul className="flex flex-col gap-tight border-t rx-line pt-default">
          {notRanked.map((m) => (
            <li key={m.skillId} className="text-caption rx-muted">
              Not ranked, {name(m.skillId)}: {m.why}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
