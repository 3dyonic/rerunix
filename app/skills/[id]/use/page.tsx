import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel, Section } from "@/components/parts";
import { EmptyState } from "@/components/common/EmptyState";
import { NotYet } from "@/components/common/NotYet";
import { AllowSessions } from "@/components/observe/AllowSessions";
import { LineRow, Tiles, chipsOf, proofOf, sampleLine } from "@/components/observe/parts";
import { getSnapshot } from "@/lib/server";
import { plural } from "@/lib/format";
import { findSkill } from "@/src/core/data";
import { observedUse } from "@/src/core/real-use";
import type { ObservedUse } from "@/src/api/schema";
import { readRuns, sideBySide } from "@/src/core/runs";
import { RunPair } from "@/components/judged/RunPair";
import { firstPrompt, runningStage } from "@/src/core/stage";
import { absolute } from "@/src/core/paths";
import { readFlags } from "@/src/core/flags";

const SHOWN = 8;

export default async function RealUsePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snap = await getSnapshot();
  const skill = findSkill(snap, id);
  if (!skill) notFound();
  const o = observedUse(snap, id);
  if (!o) {
    return (
      <NotYet title="No real use to show for this skill">
        Rerunix reads your own Claude Code sessions on this machine and shows, line by line, what Claude did after it loaded this
        skill. Nothing leaves your machine.
      </NotYet>
    );
  }
  const base = `/skills/${skill.id}/anatomy/lines`;
  // Judged runs are real verdicts kept in this repo: never shown with sample data.
  const kept = snap.sample ? [] : readRuns(skill.id);
  const b = kept.some((v) => v.source === "staged") ? sideBySide(kept).benefit : null;
  const judgedLine = b
    ? `In the judged runs, checks passed ${b.with.passed} of ${b.with.of} times with the skill and ${b.without.passed} of ${b.without.of} without it, in the same cases.`
    : kept.length
      ? "No job has fair judged runs both with the skill and without it yet, so there is nothing to compare."
      : null;
  const slot = (
    <>
      <h2 className="text-heading">With the skill and without it</h2>
      <p className="text-body rx-muted rx-measure">
        Real use shows what happened, not whether the skill was the reason. Runs of the same task with the skill and without it show that.{" "}
        {judgedLine ?? "Not run yet. Rerunix can run a task here with the skill and without it, on your own Claude Code, and judge both runs from their logs. You see the cost before anything starts."}
      </p>
      {kept.length > 0 && (
        <Link href={`/skills/${skill.id}/benchmark`} className="rx-link text-body">
          See the judged runs on the Benchmark tab
        </Link>
      )}
    </>
  );
  return (
    <>
      {o.state === "not-allowed" && (
        <EmptyState art="real-use" title="Rerunix has not read your sessions yet" actions={<AllowSessions />}>
          It reads the session files on this machine, keeps one proving line per finding and sends nothing anywhere. You can turn it
          off and forget what was kept.
        </EmptyState>
      )}
      {o.state === "never-loaded" && (
        <EmptyState art="waiting" title="Claude has not loaded this skill in this repo">
          {o.sessionsRead
            ? `Checked ${plural(o.sessionsRead, "session")}. The skill was listed in ${o.listedIn} of them and never picked.`
            : "There are no Claude Code sessions of this repo on this machine yet."}
        </EmptyState>
      )}
      {o.state === "seen" && (
        <Section title="What Claude did with this skill in your sessions" note={sampleLine(o)}>
          {o.judged === 0 ? (
            <p className="text-body rx-muted">No session can be counted yet, so there is nothing to show line by line.</p>
          ) : (
            <>
              <Tiles o={o} />
              <p className="text-caption rx-muted">
                {o.judged === 1
                  ? "One session is too few to call a pattern. The lines below show what happened that one time."
                  : `These are counts, not a grade. ${plural(o.judged, "session")} is a small sample, so read each line on its own.`}
              </p>
              <Lines o={o} base={base} flagged={new Set(snap.sample ? [] : readFlags().filter((f) => f.skill === skill.id).map((f) => f.line))} />
            </>
          )}
        </Section>
      )}
      {o.skillSide.length > 0 && (
        <Section title="Where the skill promises more than it holds" note="Read from the SKILL.md alone. No session is needed for these.">
          <ul className="flex flex-col gap-tight">
            {o.skillSide.map((s) => (
              <LineRow key={s.where + s.kind} where={s.where} kind={s.kind} text={s.text} chips={[{ label: "Only says it", tone: "says" }]} />
            ))}
          </ul>
        </Section>
      )}
      {o.state === "seen" && (
        <Panel className="rx-sunken">
          {snap.sample ? (
            <div className="flex flex-col gap-tight">{slot}</div>
          ) : (
            <RunPair skillId={skill.id} prompt={firstPrompt({ id: skill.id, name: skill.name, file: absolute(skill.path) })} running={runningStage(skill.id)} again={kept.some((v) => v.source === "staged")}>
              {slot}
            </RunPair>
          )}
        </Panel>
      )}
    </>
  );
}

function Lines({ o, base, flagged }: { o: ObservedUse; base: string; flagged: Set<string> }) {
  return (
    <ul className="flex flex-col gap-tight">
      {o.lines.slice(0, SHOWN).map((l) => (
        <LineRow
          key={l.lineId}
          where={`Line ${l.n}`}
          kind={l.kind}
          text={l.text}
          href={`${base}/${l.lineId}`}
          chips={[...chipsOf(l, o.judged), ...(flagged.has(l.lineId) ? [{ label: "Flagged from chat", tone: "none" as const }] : [])]}
          proof={proofOf(l)}
          note={l.conditional && l.counts["did-not-come-up"] ? "The line has a condition, so a session without it is not counted as skipped." : undefined}
        />
      ))}
      {o.lines.length > SHOWN && (
        <li className="text-caption rx-muted">
          Showing {SHOWN} of {o.lines.length} checked lines. <Link href={`${base}/${o.lines[SHOWN].lineId}`} className="rx-link">See the rest</Link>
        </li>
      )}
      {o.lines.length === 0 && <li className="text-body rx-muted">No check fits any line of this skill yet.</li>}
      {o.onlySaysIt.length > 0 && (
        <li className="rx-well flex flex-wrap items-center justify-between gap-default">
          <span className="text-body">
            {plural(o.onlySaysIt.length, "line only says", "lines only say")} it. Nothing in a session can show whether Claude kept{" "}
            {o.onlySaysIt.length === 1 ? "it" : "them"}. {o.onlySaysIt.length === 1 ? "It waits" : "They wait"} on your rating list.
          </span>
          <Link href={`${base}/${o.onlySaysIt[0].lineId}`} className="rx-chip border rx-line rx-surface rx-link text-caption font-semibold">
            See {o.onlySaysIt.length === 1 ? "the line" : `the ${o.onlySaysIt.length} lines`}
          </Link>
        </li>
      )}
    </ul>
  );
}
