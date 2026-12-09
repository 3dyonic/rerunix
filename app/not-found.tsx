import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Centered } from "@/components/common/Centered";

export default function NotFound() {
  return (
    <Centered
      art="lost"
      chip="404"
      title="This page isn’t here."
      lead="The job or skill may have been removed since the last scan, or the link has a typo. These pages are a good place to start."
      actions={
        <>
          <Button asChild>
            <Link href="/jobs">Go to jobs</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/skills">See all skills</Link>
          </Button>
        </>
      }
    />
  );
}
