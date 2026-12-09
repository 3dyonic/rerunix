"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/design-system/src/lib/utils";

export function NavLink({ href, children, count }: { href: string; children: ReactNode; count?: ReactNode }) {
  const path = usePathname();
  const params = useSearchParams();
  const [base, query] = href.split("?");
  const want = new URLSearchParams(query ?? "");
  const current = query
    ? path === base && [...want].every(([k, v]) => params.get(k) === v)
    : (path === base || path.startsWith(base + "/")) && !(base === "/skills" && (params.has("source") || params.has("origin")));
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn(
        "flex items-center justify-between gap-tight px-map-x2 py-map-x1 rx-radius-control text-body",
        // A pill, as on the website. The current page is marked by weight as well as colour.
        current ? "rx-selected rx-link font-semibold" : "rx-fg hover:rx-highlight",
      )}
    >
      <span className="truncate" title={typeof children === "string" ? children : undefined}>
        {children}
      </span>
      {count !== undefined && <span className="text-caption rx-muted">{count}</span>}
    </Link>
  );
}
