import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/parts";

export default function NotFound() {
  return (
    <PageHeader
      title="This page isn't here"
      lead="The job or skill may have been removed since the last scan, or the link has a typo."
      actions={
        <Button asChild>
          <Link href="/jobs">Go to jobs</Link>
        </Button>
      }
    />
  );
}
