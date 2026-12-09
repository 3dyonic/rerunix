"use client";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Centered } from "@/components/common/Centered";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <Centered
      art="problem"
      chip="Couldn’t load"
      title="This screen couldn’t load."
      lead={<>Rerunix hit a problem reading your repo: {error.message || "no details"}. Nothing was changed.</>}
      actions={
        <>
          <Button onClick={reset}>Try again</Button>
          <Button asChild variant="secondary">
            <Link href="/sources">Check sources</Link>
          </Button>
        </>
      }
    />
  );
}
