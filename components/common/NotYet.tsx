import type { ReactNode } from "react";
import { EmptyState } from "@/components/common/EmptyState";
import { SampleButton } from "@/components/common/SampleButton";

/** What a screen shows when its data comes from Phase 2 or a step not taken yet. */
export function NotYet({
  title,
  children,
  action,
  art = "waiting",
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  /** waiting (default) for "not yet", problem for something to fix. */
  art?: string;
}) {
  return (
    <EmptyState art={art} title={title} actions={action ?? (art === "waiting" ? <SampleButton /> : undefined)}>
      {children}
    </EmptyState>
  );
}
