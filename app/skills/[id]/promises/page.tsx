import { notFound } from "next/navigation";
import { Badge } from "@ds/badge";
import Link from "next/link";
import { Check, Dot, Hash, Pencil } from "lucide-react";
import { Section } from "@/components/parts";
import { NotYet } from "@/components/common/NotYet";
import { getSnapshot } from "@/lib/server";
import { findSkill } from "@/src/core/data";
import { promisesFor } from "@/src/core/promises-view";

export default async function Promises({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snap = await getSnapshot();
  if (!findSkill(snap, id)) notFound();
  const view = promisesFor(snap, id);
  if ("notChecked" in view) {
    return (
      <NotYet title="Promises not checked" art="problem">
        {view.notChecked} The same answer comes from <code>npx rerunix check {id}</code>.
      </NotYet>
    );
  }
  const { promises: p, coverage } = view;
  const scripts = p.items.filter((i) => i.by === "script");
  const rated = p.items.filter((i) => i.by === "rating");
  return (
    <>
      <Section
        title={`${scripts.length} of ${p.items.length} promises are tested by scripts. You rate the other ${rated.length}.`}
        note={coverage || "Rerunix reads the promises in this SKILL.md. Each one that fits a test type becomes a script test. The rest become your rating list. Nobody writes a rubric."}
        art="skill-page"
      >
        {null}
      </Section>
      <div className="flex flex-col gap-default">
        <Section
          title={`Tested by scripts · ${scripts.length}`}
          note={<span className="text-caption">Each test passed a correct sample, failed a broken one, and gave the same answer twice.</span>}
        >
          <ul className="flex flex-col">
            {scripts.map((s) => (
              <li key={s.id} className="flex flex-col gap-tight border-t rx-line py-map-x3" title={`${s.checks} ${s.proof}`}>
                <span className="text-body">“{s.text}”</span>
                <span className="flex flex-wrap gap-tight">
                  <Badge tone="neutral">
                    <Hash aria-hidden /> {s.kind}
                  </Badge>
                  <Badge tone="success">
                    <Check aria-hidden /> Proven
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
        </Section>
        <Section
          title={`Rated by you · ${rated.length}`}
          note={<span className="text-caption">No script can judge these. You mark each one Met, Partly or Not met, for the skill and for no skill.</span>}
        >
          <ul className="flex flex-col">
            {rated.map((s) => (
              <li key={s.id} className="flex flex-col gap-tight border-t rx-line py-map-x3" title={s.whyNotScript}>
                <span className="text-body">“{s.text}”</span>
                {s.whyNotScript && <span className="text-caption rx-muted">{s.whyNotScript}</span>}
                <span className="flex flex-wrap gap-tight">
                  <Badge tone="neutral">
                    <Pencil aria-hidden /> Your rating
                  </Badge>
                  <Badge tone="neutral">
                    <Dot aria-hidden /> Criterion
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      </div>
      <p className="flex flex-wrap items-center gap-default text-data font-data rx-muted">
        Checks hash {p.checksHash} · frozen before any run · SKILL.md version {p.skillVersion}
        <Link href={`/tests/${id}`} className="text-label font-sans rx-fg">
          See the tests
        </Link>
      </p>
    </>
  );
}
