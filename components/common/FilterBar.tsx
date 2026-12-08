"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { NativeSelect, NativeSelectOption } from "@ds/native-select";
import { Label } from "@ds/label";

export interface FilterDef {
  key: string;
  label: string;
  options: { value: string; label: string }[];
}

/** Filters and sort as plain selects. Each choice is in the URL, so a view can be shared or reloaded. */
export function FilterBar({ filters, count }: { filters: FilterDef[]; count: string }) {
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
  return (
    <div className="flex flex-wrap items-end justify-between gap-default border-y rx-line py-map-x2">
      <div className="flex flex-wrap items-end gap-default">
        {filters.map((f) => (
          <div key={f.key} className="flex flex-col gap-map-x1">
            <Label htmlFor={`f-${f.key}`} className="text-caption rx-muted">
              {f.label}
            </Label>
            <NativeSelect id={`f-${f.key}`} value={params.get(f.key) ?? ""} onChange={(e) => set(f.key, e.target.value)}>
              {f.options.map((o) => (
                <NativeSelectOption key={o.value} value={o.value}>
                  {o.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        ))}
      </div>
      <p className="text-caption rx-muted">{count}</p>
    </div>
  );
}
