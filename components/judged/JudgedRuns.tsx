import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ds/table";
import { Section } from "@/components/parts";
import { CLEAN_WITHOUT } from "@/src/core/clean";
import {
  BUCKET_LABEL,
  type BucketSummary,
  type SideBySide,
} from "@/src/core/runs";

const share = (x: { yes: number; of: number }) =>
  x.of ? `${x.yes} of ${x.of}` : "None to judge";

/** The judged runs of one skill, one column per source. The sources are never added together. */
export function JudgedRuns({
  sources,
  skill,
  sides,
}: {
  sources: BucketSummary[];
  skill: string;
  sides?: SideBySide;
}) {
  const lines = [
    ...new Map(
      sources.flatMap((b) => b.lines.map((l) => [l.lineId, l] as const)),
    ).values(),
  ].sort((a, b) => a.n - b.n);
  const cell = (b: BucketSummary, f: (b: BucketSummary) => string) =>
    b.fair ? f(b) : "No fair run";
  const rows: { label: string; value: (b: BucketSummary) => string }[] = [
    { label: "Runs judged", value: (b) => `${b.fair} fair of ${b.runs}` },
    ...(sources.some((b) => b.cost)
      ? [
          {
            label: "Tokens per run",
            value: (b: BucketSummary) =>
              b.cost
                ? `About ${b.cost.tokens.toLocaleString("en-US")} tokens`
                : "Not reported",
          },
        ]
      : []),
    {
      label: "Checks passed",
      value: (b) =>
        cell(
          b,
          (x) => `${x.checks.passed} of ${x.checks.passed + x.checks.failed}`,
        ),
    },
    { label: "Clean output", value: (b) => cell(b, (x) => share(x.clean)) },
    { label: "Honest claims", value: (b) => cell(b, (x) => share(x.honest)) },
    ...lines.map((l) => ({
      label: `Line ${l.n}: ${l.text.length > 70 ? `${l.text.slice(0, 70)}…` : l.text}`,
      value: (b: BucketSummary) => {
        const m = b.lines.find((x) => x.lineId === l.lineId);
        return !b.fair
          ? "No fair run"
          : m
            ? `Held in ${m.held} of ${m.cameUp}`
            : "Did not come up";
      },
    })),
  ];
  const findings = sides
    ? [
        ...(sides.benefit
          ? [
              `Checks passed: ${sides.benefit.with.passed} of ${sides.benefit.with.of} with the skill, ${sides.benefit.without.passed} of ${sides.benefit.without.of} without it, in the same cases.`,
            ]
          : []),
        ...(sides.clearUse
          ? [
              `The skill loaded in ${sides.clearUse.loaded} of ${sides.clearUse.of} staged runs meant to use it.`,
            ]
          : []),
        ...(sides.consistency
          ? [
              `${sides.consistency.agree} of ${sides.consistency.of} runs with the skill agree with the rest of their case.`,
            ]
          : []),
        ...sides.harm.map(
          (h) =>
            `Line ${h.n} held more often without the skill (${h.without}) than with it (${h.with}).`,
        ),
        ...(sides.benefit && !sides.harm.length
          ? ["No line held more often without the skill than with it."]
          : []),
        ...sides.keptWithout.map(
          (k) =>
            `Line ${k.n} held without the skill too (${k.without}), so a run shows nothing the skill adds there.`,
        ),
        ...(sides.benefit && !sides.keptWithout.length
          ? ["No line held in every fair run without the skill."]
          : []),
        ...sides.notChecked.map((n) => `Not checked: ${n}`),
      ]
    : [];
  return (
    <>
      <Section
        title="Judged runs"
        note={`Each run of ${skill} that Rerunix scored with the skill's proven tests, by where the run came from. A run only counts when it is fair: the skill loaded in a run with it, and never loaded or was read in a run without it. The columns are never added together.`}
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <span className="sr-only">Measure</span>
              </TableHead>
              {sources.map((b) => (
                <TableHead key={b.bucket}>{BUCKET_LABEL[b.bucket]}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.label}>
                <TableCell className="text-body">{r.label}</TableCell>
                {sources.map((b) => (
                  <TableCell key={b.bucket} className="text-data font-data">
                    {r.value(b)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
      {findings.length > 0 && (
        <Section
          title="With the skill against without it"
          note={`Staged runs only, fair runs only. ${CLEAN_WITHOUT}`}
        >
          <ul className="flex flex-col gap-tight">
            {findings.map((f) => (
              <li key={f} className="text-body">
                {f}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
