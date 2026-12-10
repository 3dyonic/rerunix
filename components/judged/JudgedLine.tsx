import Link from "next/link";
import type { ReactNode } from "react";
import { Panel } from "@/components/parts";
import { HOW_TO_JUDGE, type LineAcross } from "@/src/core/runs";

/** One line across the skill's judged runs: staged with it, staged without it, and live turns, side by side. */
export function JudgedLine({
  across,
  skill,
  benchmark,
  run,
}: {
  across: LineAcross | null;
  skill: string;
  benchmark: string;
  /** The Run button, when runs can start here. */
  run?: ReactNode;
}) {
  return (
    <Panel className="rx-sunken">
      <h3 className="text-heading">With the skill and without it</h3>
      {!across || across.sources.length === 0 ? (
        <p className="text-body rx-muted rx-measure">
          No run of this skill has been judged yet. {HOW_TO_JUDGE(skill)}
        </p>
      ) : !across.checked ? (
        <p className="text-body rx-muted rx-measure">
          The judged runs don&apos;t check this line: no proven test holds it,
          so no run can show whether Claude kept it.
        </p>
      ) : (
        <ul className="flex flex-col gap-tight">
          {across.sources.map((s) => (
            <li key={s.bucket} className="text-body">
              {s.label}:{" "}
              {s.cameUp
                ? `held in ${s.held} of ${s.cameUp} fair runs it came up in`
                : s.fair
                  ? `came up in none of ${s.fair} fair runs`
                  : "no fair run yet"}
            </li>
          ))}
        </ul>
      )}
      {run}
      <p className="text-caption rx-muted">
        Each source is counted on its own and never added to another.{" "}
        <Link href={benchmark} className="rx-link">
          See every judged run on the Benchmark tab
        </Link>
        .
      </p>
    </Panel>
  );
}
