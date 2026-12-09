import type { ReactNode } from "react";
import { Art } from "@/components/parts";

/** A whole-screen stop, like the website's 404: big art, a chip, the display title, one line, actions. */
export function Centered({ art, chip, title, lead, actions }: { art: string; chip?: string; title: ReactNode; lead: ReactNode; actions: ReactNode }) {
  return (
    <section className="flex flex-col items-center text-center gap-default py-map-x3">
      <Art src={art} wide />
      {chip && <span className="rx-chip rx-warning-bg text-caption font-semibold">{chip}</span>}
      <h1 className="text-display">{title}</h1>
      <p className="text-body rx-muted rx-measure">{lead}</p>
      <div className="flex flex-wrap justify-center gap-tight">{actions}</div>
    </section>
  );
}
