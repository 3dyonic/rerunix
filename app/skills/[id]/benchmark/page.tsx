import Link from "next/link";
import { notFound } from "next/navigation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import { Button } from "@/components/ui/button";
import { Panel, Section, SkillMark, Stat } from "@/components/parts";
import { NotYet } from "@/components/common/NotYet";
import { k, VerdictBadge } from "@/components/jobs/parts";
import { getSnapshot } from "@/lib/server";
import { findSkill, jobsForSkill } from "@/src/core/data";
import { JudgedRuns } from "@/components/judged/JudgedRuns";
import { RunPair } from "@/components/judged/RunPair";
import { firstPrompt, runningStage } from "@/src/core/stage";
import { absolute } from "@/src/core/paths";
import { HOW_TO_JUDGE, readRuns, sideBySide, summarize } from "@/src/core/runs";

export default async function Benchmark({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snap = await getSnapshot();
  const skill = findSkill(snap, id);
  if (!skill) notFound();
  const rows = jobsForSkill(snap, id)
    .filter((j) => j.result?.sides.some((s) => s.skillId === id))
    .map((j) => {
      const r = j.result!;
      const mine = r.sides.find((s) => s.skillId === id)!;
      const none = r.sides.find((s) => s.skillId === null)!;
      const best = [...r.sides].filter((s) => s.skillId).sort((a, b) => b.passed - a.passed || a.tokensPerRun - b.tokensPerRun)[0];
      return { job: j, mine, none, best, helps: mine.passed > none.passed };
    });
  // Judged runs are real verdicts kept in this repo: never shown with sample data.
  const kept = snap.sample ? [] : readRuns(id);
  const judged = summarize(kept);
  const sides = kept.some((v) => v.source === "staged") ? sideBySide(kept) : undefined;
  // Runs start only in your own repo, and only after you confirm the estimate.
  const run = snap.sample ? null : (
    <Panel className="rx-sunken">
      <RunPair skillId={skill.id} prompt={firstPrompt({ id: skill.id, name: skill.name, file: absolute(skill.path) })} running={runningStage(skill.id)} again={kept.some((v) => v.source === "staged")}>
        <h2 className="text-heading">With the skill and without it</h2>
        <p className="text-body rx-muted rx-measure">
          {kept.some((v) => v.source === "staged") ? "Run the same task again with the skill and without it, to add to the runs above." : "Not run yet. Rerunix can run a task here with the skill and without it, on your own Claude Code, and judge both runs from their logs. You see the cost before anything starts."}
        </p>
      </RunPair>
    </Panel>
  );
  if (rows.length === 0 && judged.length)
    return (
      <>
        <JudgedRuns sources={judged} skill={skill.name} sides={sides} />
        {run}
      </>
    );
  if (rows.length === 0) {
    return (
      <>
        <NotYet title="No benchmark yet">
          {snap.sample ? "None of this skill's jobs has been run yet. Open a job and run it with and without the skill." : `No run of this skill has been judged yet. ${HOW_TO_JUDGE(skill.name)}`}
        </NotYet>
        {run}
      </>
    );
  }
  const helps = rows.filter((r) => r.helps).length;
  const bestOn = rows.filter((r) => r.best.skillId === id).length;
  const agree = rows.reduce((n, r) => n + r.mine.runsAgree, 0);
  const runs = rows.reduce((n, r) => n + r.mine.runs, 0);
  const tokens = Math.round(rows.reduce((n, r) => n + r.mine.tokensPerRun, 0) / rows.length);
  const lastRan = rows.map((r) => r.job.result!.ranAt).sort().at(-1)!;
  const title =
    helps === 0
      ? "It shows no benefit on any job it was tested on"
      : bestOn === rows.length
        ? `It helps on ${helps} of ${rows.length} jobs, and it's the best on all of them`
        : `It helps on ${helps} of ${rows.length} jobs${bestOn ? `, and it's the best on ${bestOn}` : ", but it's the best on none"}`;
  const name = (sid: string | null) => (sid ? (findSkill(snap, sid)?.name ?? sid) : "No skill");
  return (
    <>
      <section className="rx-card p-container flex flex-col gap-default">
        <p className="text-caption rx-muted">Verdict · tested {new Date(lastRan).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</p>
        <h2 className="text-display">{title}</h2>
        <div className="grid gap-default rx-stats">
          <Stat value={`${helps} of ${rows.length}`} label="jobs it helps" />
          <Stat value={`${bestOn} of ${rows.length}`} label="jobs where it's the best" />
          <Stat value={`${agree} of ${runs}`} label="runs agree" />
          <Stat value={k(tokens).replace("about", "About")} label="tokens per run" />
        </div>
      </section>
      <Section title="Job by job">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Job</TableHead>
              <TableHead>With it</TableHead>
              <TableHead>Without</TableHead>
              <TableHead>Best skill for this job</TableHead>
              <TableHead>
                <span className="sr-only">Verdict</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.job.id}>
                <TableCell>
                  <Link href={`/jobs/${r.job.id}`} className="text-body rx-fg hover:underline underline-offset-4">
                    {r.job.title}
                  </Link>
                </TableCell>
                <TableCell className="text-label">
                  {r.mine.passed} of {r.mine.total}
                </TableCell>
                <TableCell className="text-data font-data rx-muted">
                  {r.none.passed} of {r.none.total}
                </TableCell>
                <TableCell>
                  <span className="flex items-center gap-tight">
                    <SkillMark name={name(r.best.skillId)} size="small" />
                    <span className="text-label">{name(r.best.skillId)}</span>
                    <span className="text-caption rx-success">
                      {r.best.passed} of {r.best.total}
                    </span>
                  </span>
                </TableCell>
                <TableCell>
                  <VerdictBadge verdict={r.helps ? "helps" : "no-benefit"} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
      {judged.length > 0 && <JudgedRuns sources={judged} skill={skill.name} sides={sides} />}
      <Panel>
        <h2 className="text-heading">Keep {skill.name}?</h2>
        <p className="text-body rx-muted">
          Claude reads this skill whenever a job matches it, {k(skill.tokens)} tokens each time.
          {bestOn < rows.length ? " Another skill does some of its jobs better." : " It is the best skill for every job it was tested on."}
        </p>
        <div className="flex flex-wrap items-center gap-default">
          <Button disabled title="Archiving changes your repo; it arrives after Phase 1">
            Archive skill
          </Button>
          <Button variant="secondary" disabled>
            Keep skill
          </Button>
        </div>
        <p className="text-caption rx-muted">
          Archive moves it out of .claude/skills, so Claude stops loading it. You can bring it back at any time, and git keeps its
          history. This version only reads your repo, so both buttons are off for now.
        </p>
      </Panel>
    </>
  );
}
