import { redirect } from "next/navigation";

/** Rating is open on the job page now. Old links land there. */
export default async function RateRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/jobs/${id}#rate`);
}
