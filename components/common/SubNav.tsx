"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/design-system/src/lib/utils";

/** Tabs as links, so each tab is a real page with its own URL. */
export function SubNav({ items, label }: { items: { href: string; label: string; exact?: boolean }[]; label: string }) {
  const path = usePathname();
  return (
    <nav aria-label={label} className="flex flex-wrap gap-map-x1 border-b rx-line">
      {items.map((it) => {
        const current = it.exact ? path === it.href : path === it.href || path.startsWith(it.href + "/");
        return (
          <Link
            key={it.href}
            href={it.href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "text-label px-default rx-row inline-flex items-center border-b-2 -mb-px",
              current ? "rx-line-selected rx-fg" : "border-transparent rx-muted hover:rx-fg",
            )}
          >
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}
