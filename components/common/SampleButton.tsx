"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";

/** "See it with sample data": the next step on a screen whose data arrives later. Hidden in sample mode. */
export function SampleButton() {
  const router = useRouter();
  const [mode, setMode] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    fetch("/api/mode")
      .then((r) => r.json())
      .then((b: { mode?: string }) => setMode(b.mode ?? null))
      .catch(() => setMode(null));
  }, []);
  if (mode === null || mode === "sample") return null;
  return (
    <Button
      variant="secondary"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await fetch("/api/mode", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "sample" }) });
          router.refresh();
        })
      }
    >
      <FlaskConical aria-hidden />
      See it with sample data
    </Button>
  );
}
