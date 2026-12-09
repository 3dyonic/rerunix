"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/design-system/src/lib/utils";

export function NavLink({ href, children, count }: { href: string; children: ReactNode; count?: number }) {
  const path = usePathname();
  const current = path === href || path.startsWith(href + "/");
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn(
        "flex items-center justify-between gap-tight rx-row px-default rx-radius-control text-label border-l-2 border-transparent",
        current ? "rx-selected rx-line-selected" : "hover:rx-highlight",
      )}
    >
      <span>{children}</span>
      {count !== undefined && <span className="text-data font-data rx-muted">{count}</span>}
    </Link>
  );
}
