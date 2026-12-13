import { notFound } from "next/navigation";
import { Section } from "@/components/parts";
import { LineRow, Proof, StateChip, chipsOf, lineHeadline, type Tone } from "@/components/observe/parts";
import { getSnapshot } from "@/lib/server";
import { dayOnly, plural } from "@/lib/format";
import { findSkill } from "@/src/core/data";
import { anatomyFor } from "@/src/core/anatomy-view";
import { observedUse } from "@/src/core/real-use";
import type { LineState, ObservedLine } from "@/src/api/schema";
import { JudgedLine } from "@/components/judged/JudgedLine";
import { firstPrompt, runningStage } from "@/src/core/stage";
import { absolute } from "@/src/core/paths";
import { lineAcross, readRuns } from "@/src/core/runs";
import { flagOf } from "@/src/core/flags";
import { Badge } from "@ds/badge";

const SHOWN = 5;
const WORD: Record<LineState, { word: string; tone: Tone }> = {
  followed: { word: "Followed", tone: "followed" },
  broken: { word: "Broken", tone: "broken" },
  skipped: { word: "Skipped", tone: "skipped" },
  "did-not-come-up": { word: "Did not come up", tone: "none" },
};

function noteOf(line: ObservedLine, s: ObservedLine["sessions"][number]): string {
  const turn = s.turn !== undefined ? `Turn ${s.turn}. ` : "";
  if (s.state === "broken") return `${turn}Written by Claude${s.file ? ` in ${s.file}` : ""}.`;
  if (s.state === "skipped") return "It never happened after the skill was loaded.";
  if (s.state === "did-not-come-up") return "The line did not apply in this session.";
  return line.check === "never-written" ? "Claude wrote nothing the line bans." : `${turn}Run by Claude.`;
}

export default async function LinePage({ params }: { params: Promise<{ id: string; line: string }> }) {
  const { id, line } = await params;
  const snap = await getSnapshot();
  const skill = findSkill(snap, id);
  const o = skill ? observedUse(snap, id) : null;
  if (!skill || !o) notFound();
  const found = o.lines.find((l) => l.lineId === line);
  const words = o.onlySaysIt.find((l) => l.lineId === line) ?? anatomyFor(snap, id)?.lines.find((l) => l.id === line);
  if (!found && !words) notFound();
  const base = `/skills/${skill.id}/anatomy/lines`;
  const n = found?.n ?? words!.n;
  const text = found?.text ?? words!.text;
  // A flag is the person's own mark from a chat card; sample data has none.
  const flag = snap.sample ? null : flagOf(skill.id, line);
  return (
    <>
      <Section
        title={
          !found
            ? `Line ${n} only says it`
            : o.state !== "seen" || !o.judged
              ? `Line ${n} has no session to count yet`
              : `Line ${n}: ${lineHeadline(found, o.judged)}`
        }
        note={
          !found
            ? "Nothing in a session can show whether Claude kept this line. It waits on your rating list."
            : found.check === "never-written"
              ? "A rule that bans a text. Rerunix looks at what Claude wrote to files after the skill was loaded and before the session was compacted."
              : "A step that names a command. Rerunix looks for it after the skill was loaded and before the session was compacted."
        }
      >
        <p className="text-heading">“{text}”</p>
        {flag && (
          <p className="flex flex-wrap items-center gap-default text-caption rx-muted">
            <Badge tone="neutral">Flagged from chat</Badge>
            You flagged this line on {dayOnly(flag.at)}, from a Rerunix card in Claude.
          </p>
        )}
        {found && o.judged > 0 && (
          <>
            <ul className="flex flex-col gap-tight">
              {found.sessions.slice(0, SHOWN).map((s, i) => (
                <li key={s.date + i} className="border rx-line rx-radius-box p-default flex flex-wrap items-center gap-default">
                  <span className="rx-observe-where text-data font-data rx-muted">{dayOnly(s.date)}</span>
                  <span className="flex flex-col gap-map-x1 flex-1 rx-observe-text">
                    {s.proof && <Proof line={s.proof} />}
                    <span className="text-caption rx-muted">{noteOf(found, s)}</span>
                  </span>
                  <StateChip tone={WORD[s.state].tone}>{found.check === "never-written" && s.state === "followed" ? "Not written" : WORD[s.state].word}</StateChip>
                </li>
              ))}
            </ul>
            <p className="text-caption rx-muted">
              Showing {Math.min(SHOWN, found.sessions.length)} of {plural(found.sessions.length, "session")}, newest first.
              {o.notJudged.length > 0 && ` ${plural(o.notJudged.reduce((a, x) => a + x.sessions, 0), "session")} left out: the skill changed afterwards or was loaded after a compaction.`}
            </p>
          </>
        )}
        {/* Judged runs are real verdicts kept in this repo: never shown with sample data. */}
        <JudgedLine
          across={snap.sample ? null : lineAcross(readRuns(skill.id), line)}
          checkable={!!found}
          benchmark={`/skills/${skill.id}/benchmark`}
          runner={snap.sample ? undefined : { skillId: skill.id, prompt: firstPrompt({ id: skill.id, name: skill.name, file: absolute(skill.path) }), running: runningStage(skill.id) }}
        />
      </Section>
      {o.lines.length + o.onlySaysIt.length > 1 && (
        <Section title={o.judged ? `The other lines, same ${plural(o.judged, "session")}` : "The other lines"}>
          <ul className="flex flex-col gap-tight">
            {o.lines.map((l) => (
              <LineRow key={l.lineId} where={`Line ${l.n}`} kind={l.kind} text={l.text} href={`${base}/${l.lineId}`} selected={l.lineId === line} chips={chipsOf(l, o.judged)} />
            ))}
            {o.onlySaysIt.slice(0, SHOWN).map((l) => (
              <LineRow
                key={l.lineId}
                where={`Line ${l.n}`}
                kind="Words"
                text={l.text}
                href={`${base}/${l.lineId}`}
                selected={l.lineId === line}
                chips={[{ label: "Only says it", tone: "says" }]}
              />
            ))}
          </ul>
          <p className="text-caption rx-muted">
            Showing {o.lines.length + Math.min(SHOWN, o.onlySaysIt.length)} of {plural(o.lines.length + o.onlySaysIt.length, "line")}. “Followed” only says the
            session shows it. It does not say the skill was the reason.
          </p>
        </Section>
      )}
    </>
  );
}
