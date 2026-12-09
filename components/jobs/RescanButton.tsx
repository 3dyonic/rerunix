"use client";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@ds/dialog";
import { ScanProgress, useStreamingScan } from "./ScanProgress";

/** Rescans the repo and shows the scan as it happens in a dialog, then refreshes the page. */
export function RescanButton({ disabled, variant = "primary" }: { disabled?: boolean; variant?: "primary" | "secondary" | "ghost" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const done = useCallback(() => {
    setOpen(false);
    router.refresh();
  }, [router]);
  const { view, error, run } = useStreamingScan(done);
  return (
    <>
      <Button
        variant={variant}
        disabled={disabled || open}
        title={disabled ? "Turn off sample data to scan your own repo" : undefined}
        onClick={() => {
          setOpen(true);
          void run();
        }}
      >
        Rescan repo
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="rx-scan-dialog">
          <DialogTitle className="sr-only">Rescanning your repo</DialogTitle>
          <DialogDescription className="sr-only">Rerunix reads every SKILL.md again. It changes nothing in them.</DialogDescription>
          {error ? <p role="alert" className="text-body rx-danger">{error}</p> : <ScanProgress view={view} folder="your repo" />}
        </DialogContent>
      </Dialog>
    </>
  );
}
