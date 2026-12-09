"use client";
import { useRouter } from "next/navigation";
import { useId, useTransition } from "react";
import { Switch } from "@ds/switch";
import { Label } from "@ds/label";

/** Turns the labelled sample data on and off. The choice is kept in a cookie on this machine. */
export function ModeSwitch({ sample }: { sample: boolean }) {
  const router = useRouter();
  const id = useId();
  const [pending, start] = useTransition();
  return (
    <div className="flex items-center gap-tight">
      <Switch
        id={id}
        checked={sample}
        disabled={pending}
        onCheckedChange={(on) =>
          start(async () => {
            await fetch("/api/mode", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ mode: on ? "sample" : "auto" }),
            });
            router.refresh();
          })
        }
      />
      <Label htmlFor={id} className="text-label">
        Show sample data
      </Label>
    </div>
  );
}
