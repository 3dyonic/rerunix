import { notFound } from "next/navigation";
import { Panel, Section } from "@/components/parts";
import { HELD } from "@/components/anatomy/parts";
import { getSnapshot } from "@/lib/server";
import { findSkill } from "@/src/core/data";
import { anatomyFor } from "@/src/core/anatomy-view";
import type { HeldBy } from "@/src/api/schema";

export default async function HeldByScript({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snap = await getSnapshot();
  const a = anatomyFor(snap, id);
  if (!findSkill(snap, id) || !a || !a.heldByScript) notFound();
  const focus = a.lines.find((l) => l.id === a.focusLine)!;
  const h = a.heldByScript;
  const after: Record<HeldBy, number> = { ...a.ladder, script: a.ladder.script + 1, words: a.ladder.words - 1 };
  return (
    <>
      <Section
        title={`Line ${focus.n} would be held by a script. The skill checks itself.`}
        note="Rerunix makes the Banned words test, proves it fails on a broken deck and passes a good one, then adds it to the skill. Then Claude runs it during real use too. Phase 1 shows the change; it doesn't write it."
      >
        <ul className="flex flex-col rx-narrow">
          {(["script", "tool", "template", "words"] as HeldBy[]).map((k) => (
            <li key={k} className="grid rx-ladder items-center gap-default border-b rx-line py-map-x2">
              <span className="text-label">{HELD[k].word}</span>
              <span className="text-title font-data">{after[k]}</span>
              <span className="text-caption rx-muted">{after[k] !== a.ladder[k] ? `was ${a.ladder[k]}` : ""}</span>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="What changes in the skill">
        <Panel>
          <p className="text-label">New file</p>
          <p className="text-data font-data rx-success">+ {h.file}</p>
          <p className="text-label">SKILL.md, line {focus.n}</p>
          <pre className="rx-sunken rx-radius-box p-default text-data font-data whitespace-pre-wrap">
            <span className="rx-danger">− {h.before}</span>
            {"\n"}
            <span className="rx-success">+ {h.after}</span>
          </pre>
          <p className="text-caption rx-muted">Same line, one sentence added, so the count stays {a.instructionLines}. Nothing else in the file changes.</p>
        </Panel>
      </Section>
      <Section title="What happens next">
        <p className="text-body rx-measure">
          This is a new version of the skill ({h.versionFrom} → {h.versionTo}). Old results show “Changed since proof” until you run the
          job again. The file names the script, but only a run shows it ran. After the next run, this line shows “script ran in N of M
          runs”.
        </p>
      </Section>
    </>
  );
}
