/** Small formatting helpers shared by screens. Plain words, no jargon. */

export function plural(n: number, one: string, many = one + "s"): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function pct(x: number): string {
  return `${Math.round(x * 100)}%`;
}

export function tokensK(n: number): string {
  return n >= 1000 ? `about ${Math.round(n / 1000)}k tokens` : `${n} tokens`;
}

export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 90) return "just now";
  const m = Math.round(s / 60);
  if (m < 90) return `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} hours ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function day(iso: string, timeZone?: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** The day alone, such as "9 Dec", where the time of day adds nothing. */
export function dayOnly(iso: string, timeZone?: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { timeZone, day: "numeric", month: "short" });
}

/** A stable category hue 1 to 5 for a name, so a skill keeps its colour everywhere. */
export function hue(name: string): 1 | 2 | 3 | 4 | 5 {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return ((h % 5) + 1) as 1 | 2 | 3 | 4 | 5;
}
