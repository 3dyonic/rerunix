import type { Metadata } from "next";
import { Badge } from "@ds/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import { PageHeader, Panel, Section } from "@/components/parts";
import { NotYet } from "@/components/common/NotYet";
import { getSnapshot } from "@/lib/server";

export const metadata: Metadata = { title: "Create a skill" };

const STEPS = ["Declare", "Tests before the body", "Draft until green", "Publish v1"];
const STATE = {
  green: { tone: "success", word: "Passes" },
  red: { tone: "warning", word: "Fails" },
  running: { tone: "neutral", word: "Running" },
  waiting: { tone: "neutral", word: "Waiting" },
} as const;

export default async function Create() {
  const snap = await getSnapshot();
  const d = snap.drafts[0];
  const head = (
    <PageHeader
      title="Create a skill"
      lead="Answer a few questions about the job. Each answer creates a test, and the tests are frozen before the skill's body is written. The draft stays a draft until every test passes."
    />
  );
  if (!d) {
    return (
      <>
        {head}
        <NotYet title="Creating skills arrives later">The questions, frozen tests and the check for skills that already do the same job come after the engine (Phase 3).</NotYet>
      </>
    );
  }
  const answered = d.questions.filter((q) => q.answer).length;
  return (
    <>
      {head}
      <ol className="flex flex-wrap gap-default" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s} className={`flex items-center gap-tight text-label ${i === 0 ? "rx-fg" : "rx-muted"}`}>
            <span className={`inline-flex size-[var(--size-control-compact)] items-center justify-center rx-radius-control ${i === 0 ? "rx-selected" : "rx-sunken"}`}>{i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
      <Section title={`Draft: ${d.name}`} note={`Scheme ${d.scheme}, picked by rule from the first answer. ${answered} of ${d.questions.length} questions answered.`}>
        <div className="flex flex-col gap-default">
          {d.questions.map((q) => (
            <Panel key={q.id}>
              <div className="flex flex-wrap items-start justify-between gap-default">
                <div className="flex flex-col gap-map-x1">
                  <span className="text-caption rx-muted font-data">{q.id}</span>
                  <span className="text-heading">{q.text}</span>
                </div>
                {q.preloaded && <Badge tone="neutral">Preloaded by {d.scheme}</Badge>}
              </div>
              <ul className="flex flex-col gap-map-x1">
                {q.options.map((o) => (
                  <li key={o.id} className={`flex flex-wrap items-center justify-between gap-default px-default rx-row rx-radius-control border ${q.answer === o.id ? "rx-selected rx-line-selected" : "rx-line"}`}>
                    <span className="text-body">{o.label}</span>
                    <span className="text-caption rx-muted">creates {o.creates}</span>
                  </li>
                ))}
              </ul>
              {q.answer ? (
                <p className="text-body">
                  <span className="text-label">Why: </span>
                  {q.why}
                </p>
              ) : (
                <p className="text-body rx-muted">Not answered yet.</p>
              )}
              {q.check && <p className={`text-caption ${q.check.ok ? "rx-success" : "rx-danger"}`}>Check: {q.check.says}</p>}
            </Panel>
          ))}
        </div>
      </Section>
      {d.duplicates.length > 0 && (
        <Section title="A skill you already have does most of this" note="Found by comparing promises with the skills in this repo. Fork it instead of starting over?">
          {d.duplicates.map((x) => (
            <Panel key={x.skill}>
              <p className="text-heading">
                {x.skill} <span className="text-caption rx-muted">from {x.maker} · shares {x.overlap}</span>
              </p>
              <ul className="list-disc pl-default text-body">
                {x.shared.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </Panel>
          ))}
        </Section>
      )}
      <Section title="Where every value comes from" note="Each field of the draft traces back to the answers that made it.">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Field</TableHead>
              <TableHead>Value</TableHead>
              <TableHead>From</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {d.trace.map((t) => (
              <TableRow key={t.field}>
                <TableCell className="text-data font-data">{t.field}</TableCell>
                <TableCell className="text-body">{t.value}</TableCell>
                <TableCell className="text-data font-data">{t.from.join(", ")}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
      <Section title="Draft until green" note="Strong checks decide. Advisory ones are shown and never block.">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Check</TableHead>
              <TableHead>Kind</TableHead>
              <TableHead>Strength</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Note</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {d.board.map((b) => (
              <TableRow key={b.row}>
                <TableCell className="text-label">{b.row}</TableCell>
                <TableCell className="text-body">{b.kind}</TableCell>
                <TableCell className="text-body">{b.strength === "n/a" ? "–" : b.strength}</TableCell>
                <TableCell>
                  <Badge tone={STATE[b.state].tone}>{STATE[b.state].word}</Badge>
                </TableCell>
                <TableCell className="text-body">{b.note}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
    </>
  );
}
