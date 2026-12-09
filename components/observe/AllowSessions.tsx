"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

/** The one-time yes to reading the session logs on this machine. */
export function AllowSessions() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      disabled={pending}
      onClick={() =>
        start(async () => {
          await fetch("/api/sessions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ allowed: true }) });
          router.refresh();
        })
      }
    >
      Allow reading
    </Button>
  );
}
