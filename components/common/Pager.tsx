import Link from "next/link";
import { Button } from "@/components/ui/button";
import { pageWindow } from "@/lib/pages";

/**
 * As in Figma 1.3: "Showing 1–6 of 28 jobs" on the left; Previous, a short run of page numbers with
 * the current one boxed, and Next on the right. Long lists fold the middle into "…".
 */
export function Pager({ page, pages, href, total, shown, noun }: { page: number; pages: number; href: (p: number) => string; total: number; shown: [number, number]; noun: string }) {
  if (total === 0) return null;
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-default pt-map-x2">
      <p className="text-caption rx-muted">
        Showing {shown[0]}–{shown[1]} of {total} {noun}
      </p>
      {pages > 1 && (
        <div className="flex flex-wrap items-center gap-map-x1">
          {page > 1 ? (
            <Button variant="secondary" asChild>
              <Link href={href(page - 1)}>Previous</Link>
            </Button>
          ) : (
            <Button variant="secondary" disabled>
              Previous
            </Button>
          )}
          {pageWindow(page, pages).map((p, i) =>
            p === null ? (
              <span key={`gap-${i}`} className="text-body rx-muted px-map-x2" aria-hidden>
                …
              </span>
            ) : (
              <Button key={p} variant={p === page ? "secondary" : "ghost"} asChild>
                <Link href={href(p)} aria-current={p === page ? "page" : undefined} aria-label={`Page ${p}`}>
                  {p}
                </Link>
              </Button>
            ),
          )}
          {page < pages ? (
            <Button variant="secondary" asChild>
              <Link href={href(page + 1)}>Next</Link>
            </Button>
          ) : (
            <Button variant="secondary" disabled>
              Next
            </Button>
          )}
        </div>
      )}
    </nav>
  );
}
