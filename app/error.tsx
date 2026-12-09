"use client";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/parts";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <PageHeader
      title="This screen couldn't load"
      lead={<>Rerunix hit a problem reading your repo: {error.message || "no details"}. Nothing was changed.</>}
      actions={
        <Button variant="secondary" onClick={reset}>
          Try again
        </Button>
      }
    />
  );
}
