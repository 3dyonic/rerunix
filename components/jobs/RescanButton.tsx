"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@ds/spinner";

export function RescanButton({ disabled, variant = "primary" }: { disabled?: boolean; variant?: "primary" | "secondary" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant={variant}
      disabled={disabled || pending}
      title={disabled ? "Turn off sample data to scan your own repo" : undefined}
      onClick={() =>
        start(async () => {
          await fetch("/api/scan", { method: "POST" });
          router.refresh();
        })
      }
    >
      {pending && <Spinner />} {pending ? "Scanning…" : "Rescan repo"}
    </Button>
  );
}
