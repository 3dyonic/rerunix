import type { Metadata } from "next";
import { Badge } from "@ds/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import { PageHeader, Section, SkillMark } from "@/components/parts";
import { NotYet } from "@/components/common/NotYet";
import { getSnapshot } from "@/lib/server";
import { findSkill } from "@/src/core/data";

export const metadata: Metadata = { title: "Impact" };

const GRADE = {
  high: { tone: "success", word: "High" },
  medium: { tone: "neutral", word: "Medium" },
  low: { tone: "neutral", word: "Low" },
  "not-enough-data": { tone: "neutral", word: "Not enough data" },
} as const;

/** Weekly linked PRs as a row of bars: a small, labelled chart with the numbers beside it. */
function Weeks({ weekly }: { weekly: number[] }) {
  const max = Math.max(1, ...weekly);
  return (
    <span className="inline-flex items-end gap-map-x1 h-[var(--size-icon)]" aria-label={`Linked PRs per week: ${weekly.join(", ")}`}>
      {weekly.map((w, i) => (
        <span key={i} className="w-map-x2 rx-bar" style={{ height: `${Math.max(8, (w / max) * 100)}%` }} />
      ))}
    </span>
  );
}

export default async function ImpactPage() {
  const snap = await getSnapshot();
  const head = <PageHeader title="Impact" lead="What each skill changed in real pull requests: problems its checks blocked, and whether the work stayed merged. Every number names its source." />;
  const im = snap.impact;
  if (!im) {
    return (
      <>
        {head}
        <NotYet title="No impact yet">
          Impact reads git: pull requests whose commits name a skill, the checks that ran on them, and what was merged or reverted. It
          arrives after Phase 2.
        </NotYet>
      </>
    );
  }
  return (
    <>
      {head}
      <Section title={`Grade per skill · ${im.window}`} note={`Grade rule: ${im.rule}`}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Skill</TableHead>
              <TableHead>Grade</TableHead>
              <TableHead>Linked PRs</TableHead>
              <TableHead>Problems blocked</TableHead>
              <TableHead>Merged</TableHead>
              <TableHead>Reverted</TableHead>
              <TableHead>Per week</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {im.rows.map((r) => {
              const name = findSkill(snap, r.skillId)?.name ?? r.skillId;
              const g = GRADE[r.grade];
              return (
                <TableRow key={r.skillId}>
                  <TableCell>
                    <span className="flex items-center gap-tight text-label">
                      <SkillMark name={name} size="small" /> {name}
                    </span>
                  </TableCell>
                  <TableCell>
                    <Badge tone={g.tone}>{g.word}</Badge>
                  </TableCell>
                  <TableCell numeric>
                    {r.prs}
                    <span className="block text-caption rx-muted">{r.sources.prs}</span>
                  </TableCell>
                  <TableCell numeric>
                    {r.blocks}
                    <span className="block text-caption rx-muted">{r.sources.blocks}</span>
                  </TableCell>
                  <TableCell numeric>
                    {r.merged}
                    <span className="block text-caption rx-muted">{r.sources.merged}</span>
                  </TableCell>
                  <TableCell numeric>
                    {r.reverted}
                    <span className="block text-caption rx-muted">{r.sources.reverted}</span>
                  </TableCell>
                  <TableCell>
                    <Weeks weekly={r.weekly} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <p className="text-caption rx-muted">A skill needs at least {im.minPrs} linked PRs in the window before it gets a grade.</p>
      </Section>
    </>
  );
}
