import fs from "node:fs";
import path from "node:path";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Section } from "@/components/parts";
import { getSnapshot } from "@/lib/server";
import { findSkill } from "@/src/core/data";
import { anatomyFor, sourceMargin } from "@/src/core/anatomy-view";
import { skillFiles } from "@/mock/skill-files";

function readReal(p: string): string | null {
  const abs = p.startsWith("~") ? path.join(process.env.HOME ?? "", p.slice(1)) : p;
  try {
    return fs.readFileSync(abs.endsWith("SKILL.md") ? abs : path.join(abs, "SKILL.md"), "utf8");
  } catch {
    return null;
  }
}

export default async function Source({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snap = await getSnapshot();
  const skill = findSkill(snap, id);
  if (!skill) notFound();
  const text = snap.sample ? (skillFiles[id] ?? null) : readReal(skill.path);
  const anatomy = anatomyFor(snap, id);
  const margin = anatomy ? sourceMargin(anatomy) : new Map<number, { lineId: string; text: string }[]>();
  const lines = (text ?? `---\nname: ${skill.name}\ndescription: ${skill.description}\n---\n\n(Sample data: only pdes-ux-writing has its full SKILL.md here.)`).split("\n");
  return (
    <Section
      title="SKILL.md"
      note={`${skill.path} · ${lines.length} lines · read only.${anatomy ? " Beside each line that asks for something: its kind and what holds it. Pick one to open it." : " Its lines could not be sorted, so the margin is empty."}`}
    >
      <ol className="rx-card p-container overflow-x-auto">
        {lines.map((l, i) => (
          <li key={i} id={`L${i + 1}`} className="grid rx-lines gap-default text-data font-data target:rx-selected">
            <span className="rx-muted text-right select-none">{i + 1}</span>
            <span className="whitespace-pre-wrap break-words">{l || " "}</span>
            <span className="flex flex-col items-end font-sans text-caption">
              {(margin.get(i + 1) ?? []).map((m) => (
                <Link key={m.lineId} href={`/skills/${id}/anatomy/lines?line=${encodeURIComponent(m.lineId)}`} className="rx-muted hover:underline underline-offset-4 whitespace-nowrap">
                  {m.text}
                </Link>
              ))}
            </span>
          </li>
        ))}
      </ol>
    </Section>
  );
}
