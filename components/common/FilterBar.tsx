"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { NativeSelect, NativeSelectOption } from "@ds/native-select";

export interface FilterDef {
  key: string;
  label: string;
  options: { value: string; label: string }[];
}

/**
 * One row, as in Figma 1.3: "Filter" with a compact select per filter, then the count and Sort on the
 * right. Each choice is in the URL, so a view can be shared or reloaded.
 */
export function FilterBar({ filters, sort, count }: { filters: FilterDef[]; sort?: FilterDef; count: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    router.push(`${path}?${next.toString()}`);
  };
  const select = (f: FilterDef, prefix: boolean) => (
    <NativeSelect
      key={f.key}
      aria-label={f.label}
      size="sm"
      className="text-label"
      value={params.get(f.key) ?? ""}
      onChange={(e) => set(f.key, e.target.value)}
    >
      {f.options.map((o) => (
        <NativeSelectOption key={o.value} value={o.value}>
          {prefix ? `${f.label}: ${o.label}` : o.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
  return (
    <div className="flex flex-wrap items-center justify-between gap-default">
      <div className="flex flex-wrap items-center gap-tight">
        <span className="text-label">Filter</span>
        {filters.map((f) => select(f, true))}
      </div>
      <div className="flex flex-wrap items-center gap-tight">
        <span className="text-caption rx-muted">{count}</span>
        {sort && (
          <>
            <span className="text-label">Sort</span>
            {select(sort, false)}
          </>
        )}
      </div>
    </div>
  );
}
