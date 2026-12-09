"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Looks again every few seconds while the page waits for Claude's answers. Shows nothing. */
export function Waiting({ every = 5000 }: { every?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), every);
    return () => clearInterval(t);
  }, [router, every]);
  return null;
}
