"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";

export function AcceptTest({ jobId, disagreementId, disabled }: { jobId: string; disagreementId: string; disabled?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="secondary"
      disabled={disabled || pending}
      onClick={() =>
        start(async () => {
          const r = await fetch(`/api/jobs/${jobId}/tests`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ disagreementId }),
          });
          if (r.ok) {
            router.push(`/jobs/${jobId}/test-added?d=${disagreementId}`);
            router.refresh();
          }
        })
      }
    >
      Add script test
    </Button>
  );
}
