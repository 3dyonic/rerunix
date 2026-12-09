"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/design-system/src/lib/utils";

/** Tabs as links, drawn as in the storybook Figma (6 · Skill page): small words, the current one a filled cobalt pill. */
export function SubNav({ items, label }: { items: { href: string; label: string; count?: number; exact?: boolean }[]; label: string }) {
  const path = usePathname();
  return (
    <nav aria-label={label} className="flex flex-wrap gap-map-x1">
      {items.map((it) => {
        const current = it.exact ? path === it.href : path === it.href || path.startsWith(it.href + "/");
        return (
          <Link
            key={it.href}
            href={it.href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "text-label px-default py-map-x1 rx-radius-control inline-flex items-center gap-tight",
              current ? "rx-tab-on" : "rx-fg hover:rx-highlight",
            )}
          >
            {it.label}
            {it.count !== undefined && <span>{it.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
