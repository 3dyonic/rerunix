import { cn } from "@/design-system/src/lib/utils";

/* Literal class names, so the style build sees every one. */
const SIZE = {
  caption: "rx-bone-caption",
  label: "rx-bone-label",
  heading: "rx-bone-heading",
  display: "rx-bone-display",
  art: "rx-bone-art",
} as const;

/** One loading placeholder: a thin line about the height of the text it stands for, full width. */
export function Bone({ kind = "caption", className }: { kind?: keyof typeof SIZE; className?: string }) {
  return <span aria-hidden className={cn("rx-bone", SIZE[kind], kind !== "art" && "w-full", className)} />;
}

/** The page header while a page loads: eyebrow, title, two lead lines and the art. */
export function HeaderBones() {
  return (
    <div className="rx-card p-container flex flex-wrap items-center justify-between gap-group">
      <div className="flex flex-col gap-default min-w-0 flex-1">
        <Bone kind="label" />
        <Bone kind="display" />
        <div className="flex flex-col gap-tight">
          <Bone />
          <Bone />
        </div>
      </div>
      <Bone kind="art" />
    </div>
  );
}

/** A skill or job card while it loads: source line, title and the description lines. */
export function CardBones() {
  return (
    <div className="rx-card p-container flex flex-col gap-default">
      <Bone />
      <Bone kind="heading" />
      <div className="flex flex-col gap-tight">
        <Bone />
        <Bone />
        <Bone />
      </div>
    </div>
  );
}
