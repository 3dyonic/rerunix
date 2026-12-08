import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Previous, page numbers and Next, built from Button links so every page is a real URL. */
export function Pager({ page, pages, href, total, shown, noun }: { page: number; pages: number; href: (p: number) => string; total: number; shown: [number, number]; noun: string }) {
  if (total === 0) return null;
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-default">
      <p className="text-caption rx-muted">
        Showing {shown[0]}–{shown[1]} of {total} {noun}
      </p>
      {pages > 1 && (
        <div className="flex items-center gap-map-x1">
          {page > 1 ? (
            <Button variant="secondary" asChild>
              <Link href={href(page - 1)}>Previous</Link>
            </Button>
          ) : (
            <Button variant="secondary" disabled>
              Previous
            </Button>
          )}
          {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
            <Button key={p} variant={p === page ? "secondary" : "ghost"} asChild>
              <Link href={href(p)} aria-current={p === page ? "page" : undefined}>
                {p}
              </Link>
            </Button>
          ))}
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
