"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ds/select";

/** Radix Select can't hold an empty value, so "All" uses this and maps back to no filter. */
const ALL = "__all";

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
    <Select key={f.key} value={params.get(f.key) || ALL} onValueChange={(v) => set(f.key, v === ALL ? "" : v)}>
      <SelectTrigger aria-label={f.label} className="rx-select text-label">
        <span className="flex min-w-0 items-center gap-tight">
          {prefix && <span className="rx-muted">{f.label}:</span>}
          <span className="truncate">
            <SelectValue />
          </span>
        </span>
      </SelectTrigger>
      <SelectContent className="rx-select-list" align="start">
        {f.options.map((o) => (
          <SelectItem key={o.value || ALL} value={o.value || ALL}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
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
