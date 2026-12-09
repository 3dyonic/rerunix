"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/design-system/src/lib/utils";

/** Tabs as links: plain words on one hairline, the current one in cobalt with a line under it. Never a filled pill, which reads as a button. */
export function SubNav({ items, label }: { items: { href: string; label: string; count?: number; exact?: boolean }[]; label: string }) {
  const path = usePathname();
  return (
    <nav aria-label={label} className="rx-tabs w-full">
      {items.map((it) => {
        const current = it.exact ? path === it.href : path === it.href || path.startsWith(it.href + "/");
        return (
          <Link
            key={it.href}
            href={it.href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "text-label rx-tab",
              current ? "rx-tab-on" : "hover:rx-fg",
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
