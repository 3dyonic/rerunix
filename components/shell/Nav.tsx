"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/design-system/src/lib/utils";

export function NavLink({ href, children, count }: { href: string; children: ReactNode; count?: number }) {
  const path = usePathname();
  const params = useSearchParams();
  const [base, query] = href.split("?");
  const current = query
    ? path === base && params.toString() === query
    : (path === base || path.startsWith(base + "/")) && !(base === "/skills" && params.has("source"));
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn(
        "flex items-center justify-between gap-tight px-map-x2 py-map-x1 rx-radius-control text-body",
        current ? "rx-selected rx-fg" : "rx-muted hover:rx-highlight",
      )}
    >
      <span className="truncate">{children}</span>
      {count !== undefined && <span className="text-caption rx-muted">{count}</span>}
    </Link>
  );
}
