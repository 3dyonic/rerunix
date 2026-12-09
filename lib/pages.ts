/** The pages to show: first, last, and two either side of the current one, with gaps as null. */
export function pageWindow(page: number, pages: number): (number | null)[] {
  const keep = new Set([1, pages, page - 2, page - 1, page, page + 1, page + 2].filter((p) => p >= 1 && p <= pages));
  // Near an end, keep five numbers in a row so the row does not jump about.
  if (page <= 3) for (let p = 1; p <= Math.min(5, pages); p++) keep.add(p);
  if (page >= pages - 2) for (let p = Math.max(1, pages - 4); p <= pages; p++) keep.add(p);
  const sorted = [...keep].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push(null);
    out.push(p);
  });
  return out;
}
