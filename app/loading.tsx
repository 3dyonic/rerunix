import { Skeleton } from "@ds/skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col gap-default" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-[var(--size-control-default)] w-1/2" />
      <Skeleton className="h-[var(--size-row)] w-3/4" />
      <Skeleton className="h-[var(--size-row)] w-2/3" />
    </div>
  );
}
