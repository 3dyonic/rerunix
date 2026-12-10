import Link from "next/link";
import { Panel } from "@/components/parts";
import { StateChip } from "@/components/observe/parts";
import { RunPair } from "@/components/judged/RunPair";
import type { StageJob } from "@/src/core/stage";
import type { LineAcross } from "@/src/core/runs";

/**
 * The with and without slot of one line: at rest it shows how the line held in the judged runs, by source, side by
 * side, and offers to run the comparison. A line no proven test holds gets no button: no run could show it.
 */
export function JudgedLine({
  across,
  checkable,
  benchmark,
  runner,
}: {
  across: LineAcross | null;
  /** A proven test holds this line, so a run can show whether Claude kept it. */
  checkable: boolean;
  benchmark: string;
  /** Where runs can start: not with sample data. */
  runner?: { skillId: string; prompt: string; running: StageJob | null };
}) {
  const sources = across?.sources ?? [];
  const judged = checkable && across?.checked && sources.length > 0;
  const side = (b: string) => sources.find((s) => s.bucket === b);
  const w = side("staged-with");
  const wo = side("staged-without");
  const title = !judged
    ? "With the skill and without it"
    : w && wo && w.cameUp
      ? `Held in ${w.held} of ${w.cameUp} runs with the skill. ${wo.cameUp ? `${wo.held} of ${wo.cameUp} without it.` : `It did not come up in the ${wo.fair} ${wo.fair === 1 ? "run" : "runs"} without it.`}`
      : "How this line held in the judged runs";

  const body = (
    <>
      <h3 className="text-heading">{title}</h3>
      {!checkable ? null : judged ? (
        <>
          <ul className="flex flex-col gap-tight">
            {sources.map((s) => (
              <li key={s.bucket} className="border rx-line rx-radius-box p-default flex flex-wrap items-center gap-default rx-surface">
                <span className="text-caption flex-1">
                  {s.label} · {s.fair} fair {s.fair === 1 ? "run" : "runs"}
                </span>
                <StateChip tone={!s.cameUp ? "says" : s.held === s.cameUp ? "followed" : "skipped"}>
                  {s.cameUp ? `Held in ${s.held} of ${s.cameUp}` : "Did not come up"}
                </StateChip>
              </li>
            ))}
          </ul>
          <p className="text-caption rx-muted">
            Each source is counted on its own and never added to another.{" "}
            <Link href={benchmark} className="rx-link">
              See every judged run on the Benchmark tab
            </Link>
            .
          </p>
        </>
      ) : (
        <p className="text-body rx-muted rx-measure">
          Not run yet. Rerunix can run a task here with the skill and without it, on your own Claude Code, and judge both runs from their logs. You see the cost
          before anything starts.
        </p>
      )}
    </>
  );

  if (!checkable)
    return (
      <Panel className="rx-sunken">
        <div className="flex flex-wrap items-start gap-default">
          <div className="flex flex-col gap-tight flex-1">
            {body}
            <p className="text-body rx-muted rx-measure">
              No proven test holds this line, so no run can show whether Claude kept it. Running the skill would cost tokens and prove nothing here. It waits on
              your rating list.
            </p>
          </div>
          <StateChip tone="says">Only says it</StateChip>
        </div>
      </Panel>
    );

  return (
    <Panel className="rx-sunken">
      {runner ? (
        <RunPair skillId={runner.skillId} prompt={runner.prompt} running={runner.running} again={sources.length > 0}>
          {body}
        </RunPair>
      ) : (
        <div className="flex flex-col gap-tight">{body}</div>
      )}
    </Panel>
  );
}
