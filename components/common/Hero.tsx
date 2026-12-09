import type { ReactNode } from "react";
import { Art } from "@/components/parts";

/** The first screen before any scan (Figma 1.1, 2.1): the question, one line, and the big illustration. */
export function Hero({ title, line, image, children }: { title: ReactNode; line: ReactNode; image?: string; children?: ReactNode }) {
  return (
    <section className="rx-surface border rx-line rx-radius p-container flex flex-wrap items-center justify-between gap-group">
      <div className="flex flex-col gap-default flex-1 min-w-0 rx-measure">
        <p className="text-label rx-muted">Rerunix is a skill checker engine.</p>
        <h1 className="text-display">{title}</h1>
        <p className="text-body rx-muted">{line}</p>
        {children}
      </div>
      {image && <Art src={image} wide />}
    </section>
  );
}
