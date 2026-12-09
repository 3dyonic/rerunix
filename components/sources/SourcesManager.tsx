"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@ds/input";
import { Label } from "@ds/label";
import type { Source } from "@/src/api/schema";

export function SourcesManager({ sources, sample }: { sources: Source[]; sample: boolean }) {
  const router = useRouter();
  const [path, setPath] = useState("");
  const [label, setLabel] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const call = (init: RequestInit, url = "/api/sources") =>
    start(async () => {
      setMsg(null);
      const r = await fetch(url, init);
      const body = (await r.json().catch(() => ({}))) as { message?: string };
      if (!r.ok) {
        setMsg({ ok: false, text: body.message ?? "That didn't work. Nothing was changed." });
        return;
      }
      setMsg({ ok: true, text: init.method === "DELETE" ? "Source removed. Rescan to update the list." : "Folder added. Rescan to read its skills." });
      setPath("");
      setLabel("");
      router.refresh();
    });

  return (
    <section className="rx-card p-container flex flex-col gap-group">
      <h2 className="text-heading">Folders Rerunix reads</h2>
      <ul className="flex flex-col gap-tight">
        {sources.map((s) => (
          <li key={s.id} className="rx-well flex flex-wrap items-center gap-default">
            <FolderOpen className="size-[var(--size-icon)] rx-muted" aria-hidden />
            <div className="flex flex-col flex-1 min-w-0">
              <span className="text-label">{s.label}</span>
              <span className="text-data font-data rx-muted truncate">{s.path}</span>
            </div>
            <span className="text-caption rx-muted">{s.skillCount} {s.skillCount === 1 ? "skill" : "skills"}</span>
            {s.builtIn ? (
              <span className="text-caption rx-muted">Always scanned</span>
            ) : (
              <Button variant="ghost" size="compact" className="rx-btn-sm" disabled={sample || pending} onClick={() => call({ method: "DELETE" }, `/api/sources?id=${encodeURIComponent(s.id)}`)}>
                Remove source
              </Button>
            )}
          </li>
        ))}
      </ul>
      <form
        className="flex flex-col gap-default border-t rx-line pt-group rx-narrow"
        onSubmit={(e) => {
          e.preventDefault();
          call({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path, label: label || undefined }) });
        }}
      >
        <h3 className="text-label">Add a folder of skills</h3>
        <p className="text-body rx-muted">
          A folder on this machine, such as a skills pack you cloned. Rerunix never downloads anything: clone a repo first, then add its
          folder. Sources are saved in .rerunix/config.json.
        </p>
        <div className="flex flex-col gap-map-x1">
          <Label htmlFor="src-path">Folder path</Label>
          <Input id="src-path" value={path} onChange={(e) => setPath(e.target.value)} placeholder="~/skills/product-designers-pack" disabled={sample} />
        </div>
        <div className="flex flex-col gap-map-x1">
          <Label htmlFor="src-label">Name (optional)</Label>
          <Input id="src-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Design pack" disabled={sample} />
        </div>
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={`text-body ${msg.ok ? "rx-success" : "rx-danger"}`}>
            {msg.text}
          </p>
        )}
        <div className="flex items-center gap-default">
          <Button type="submit" disabled={sample || pending || !path.trim()}>
            Add folder
          </Button>
          {sample && <span className="text-caption rx-muted">Turn off sample data to change your own sources.</span>}
        </div>
      </form>
    </section>
  );
}
