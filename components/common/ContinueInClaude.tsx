"use client";
import { useState } from "react";
import { MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Takes the person back to Claude with the question for this page. It copies the question, then says where to paste
 * it. It opens nothing and sends nothing: the question goes to Claude only when the person pastes and sends it.
 */
export function ContinueInClaude({ ask }: { ask: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="inline-flex flex-wrap items-center gap-default">
      <Button
        variant="secondary"
        size="compact"
        className="rx-btn-sm shrink-0"
        onClick={async () => {
          await navigator.clipboard?.writeText(ask).catch(() => undefined);
          setDone(true);
        }}
      >
        <MessageSquare aria-hidden className="size-[var(--size-icon)]" />
        Continue in Claude
      </Button>
      {done && (
        <span className="text-caption rx-muted" role="status">
          Copied. Paste it in your chat with Claude and send it.
        </span>
      )}
    </span>
  );
}
