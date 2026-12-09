import { CardBones, HeaderBones } from "@/components/common/Bones";

/** Shown while a page loads: the header and a few cards, shaped like the real page. */
export default function Loading() {
  return (
    <div className="flex flex-col gap-group" aria-busy="true" aria-label="Loading">
      <HeaderBones />
      <div className="grid gap-default rx-cards">
        {Array.from({ length: 6 }, (_, i) => (
          <CardBones key={i} />
        ))}
      </div>
    </div>
  );
}
