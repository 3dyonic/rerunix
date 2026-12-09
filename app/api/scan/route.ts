import { NextResponse } from "next/server";
import { scan, scanSteps, writeScan, type ScanResult } from "@/src/core/scan";

/**
 * Runs the read-only scan of this repo and its sources, and switches the app to your repo.
 * With ?stream=1 the answer is NDJSON: one line per step (start, then each SKILL.md read), then
 * a "done" line with the totals, so the page can show the scan as it happens.
 */
export async function POST(req: Request) {
  if (new URL(req.url).searchParams.get("stream") !== "1") {
    const result = scan();
    writeScan(result);
    const res = NextResponse.json({ mode: "real", sample: false, data: summary(result) });
    res.cookies.delete("rerunix-mode");
    return res;
  }
  const enc = new TextEncoder();
  const steps = scanSteps();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        // Send a batch of steps, then let the response flush before reading more files.
        for (let i = 0; i < 8; i++) {
          const r = steps.next();
          if (r.done) {
            writeScan(r.value);
            controller.enqueue(enc.encode(JSON.stringify({ type: "done", ...summary(r.value) }) + "\n"));
            controller.close();
            return;
          }
          controller.enqueue(enc.encode(JSON.stringify(r.value) + "\n"));
        }
        await new Promise((ok) => setImmediate(ok));
      } catch (e) {
        controller.enqueue(enc.encode(JSON.stringify({ type: "error", message: e instanceof Error ? e.message : String(e) }) + "\n"));
        controller.close();
      }
    },
  });
  const res = new NextResponse(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
  res.cookies.delete("rerunix-mode");
  return res;
}

function summary(result: ScanResult) {
  const counts = new Map<string, number>();
  for (const s of result.skills) {
    const label = s.origin?.label ?? "Other";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return {
    skills: result.skills.length,
    jobs: result.jobs.length,
    shared: result.jobs.filter((j) => j.claims.length > 1).length,
    problems: result.problems,
    scannedAt: result.scannedAt,
    sources: [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
  };
}
