"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@ds/checkbox";
import { Label } from "@ds/label";
import { Spinner } from "@ds/spinner";
import type { Source } from "@/src/api/schema";
import { AddSkillField } from "@/components/common/AddSkillField";

/** Step 1: load your skills. The scan only reads SKILL.md files; the one file it writes is .rerunix/scan.json. */
export function ScanCard({
  sources,
  sample,
  title = "Step 1 · Load your skills",
  line = "Rerunix looks for SKILL.md files in the folders below. Each job a skill claims becomes a job here, and jobs that two skills share become one.",
}: {
  sources: Source[];
  sample: boolean;
  title?: string;
  line?: string;
}) {
  const router = useRouter();
  const id = useId();
  const [allowed, setAllowed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const scan = () =>
    start(async () => {
      setError(null);
      const res = await fetch("/api/scan", { method: "POST" });
      if (!res.ok) {
        setError("The scan stopped before it finished. Check that the folders below exist, then scan again.");
        return;
      }
      router.push("/scan");
      router.refresh();
    });
  return (
    <section className="rx-surface border rx-line rx-radius p-container flex flex-col gap-default">
      <div className="flex flex-col gap-map-x1">
        <h2 className="text-title">{title}</h2>
        <p className="text-body rx-muted">{line}</p>
      </div>
      <div className="flex flex-col gap-tight">
        <p className="text-label">Where to look</p>
        <ul className="flex flex-col border rx-line rx-radius-control">
          {sources.map((s) => (
            <li key={s.id} className="flex items-center gap-tight px-default rx-row border-b last:border-b-0 rx-line">
              <FolderOpen className="size-[var(--size-icon)] rx-muted" aria-hidden />
              <span className="text-data font-data truncate flex-1">{s.path}</span>
              {s.builtIn && <span className="text-caption rx-muted">default</span>}
            </li>
          ))}
        </ul>
        <Button variant="ghost" className="w-fit" asChild>
          <Link href="/sources">+ Add path</Link>
        </Button>
      </div>
      <div className="flex items-start gap-tight">
        <Checkbox id={id} checked={allowed} onCheckedChange={(v) => setAllowed(v === true)} disabled={sample} />
        <Label htmlFor={id} className="text-body">
          I allow Rerunix to read the skills in these folders. It changes nothing in them.
        </Label>
      </div>
      {error && (
        <p role="alert" className="text-body rx-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-default">
        <Button onClick={scan} disabled={!allowed || pending || sample}>
          {pending && <Spinner />} {pending ? "Scanning…" : "Scan repo"}
        </Button>
        {!allowed && !sample && <span className="text-caption rx-muted">Tick the box to scan.</span>}
        {sample && <span className="text-caption rx-muted">Turn off sample data to scan your own repo.</span>}
      </div>
      <div className="flex flex-col gap-tight border-t rx-line pt-default">
        <p className="text-label">Add an external skill</p>
        <AddSkillField />
      </div>
    </section>
  );
}
