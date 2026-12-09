import { Check, X, Minus } from "lucide-react";
import { Badge } from "@ds/badge";
import { cn } from "@/design-system/src/lib/utils";

export const k = (n: number) => (n >= 1000 ? `about ${Math.round(n / 1000)}k` : String(n));

export function PassFail({ value }: { value: "pass" | "fail" | "n/a" | undefined }) {
  if (value === "pass")
    return (
      <span className="inline-flex items-center gap-map-x1 rx-success text-label">
        <Check className="size-[var(--size-icon)]" aria-hidden /> Pass
      </span>
    );
  if (value === "fail")
    return (
      <span className="inline-flex items-center gap-map-x1 rx-danger text-label">
        <X className="size-[var(--size-icon)]" aria-hidden /> Fail
      </span>
    );
  return (
    <span className="inline-flex items-center gap-map-x1 rx-muted text-label">
      <Minus className="size-[var(--size-icon)]" aria-hidden /> Not checked
    </span>
  );
}

const VERDICT = {
  best: { tone: "success", word: "Best" },
  helps: { tone: "success", word: "Helps" },
  "no-benefit": { tone: "neutral", word: "No benefit shown" },
  baseline: { tone: "neutral", word: "Baseline" },
} as const;

export function VerdictBadge({ verdict }: { verdict: keyof typeof VERDICT }) {
  const v = VERDICT[verdict];
  return <Badge tone={v.tone}>{v.word}</Badge>;
}

/** "▬▬▬▬▬▬ 6 of 6": one block per check, filled for each pass (Figma 1.6). */
export function Segments({ passed, total, strong, baseline }: { passed: number; total: number; strong?: boolean; baseline?: boolean }) {
  return (
    <span className="inline-flex items-center gap-tight" title={`${passed} of ${total} checks passed`}>
      <span className="inline-flex gap-map-hairline" aria-hidden>
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={cn("inline-block w-map-x3 h-map-x2 rx-radius-control", i < passed ? (baseline ? "rx-bar" : "rx-success-solid") : "rx-sunken")}
          />
        ))}
      </span>
      <span className={cn("text-data font-data whitespace-nowrap", strong ? "rx-success font-semibold" : "rx-fg")}>
        {passed} of {total}
      </span>
    </span>
  );
}
