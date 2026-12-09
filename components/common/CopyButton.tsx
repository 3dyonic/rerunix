"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Copies a line of text, then says so for a moment. */
export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="secondary"
      size="compact"
      className="rx-btn-sm shrink-0"
      aria-label={`${label}: ${text}`}
      onClick={async () => {
        await navigator.clipboard?.writeText(text).catch(() => undefined);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? <Check aria-hidden className="size-[var(--size-icon)]" /> : <Copy aria-hidden className="size-[var(--size-icon)]" />}
      {done ? "Copied" : label}
    </Button>
  );
}
