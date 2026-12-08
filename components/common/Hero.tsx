/* eslint-disable @next/next/no-img-element */
import type { ReactNode } from "react";

/** The marketing hero, for empty states only. */
export function Hero({ title, line, image, children }: { title: ReactNode; line: ReactNode; image?: string; children?: ReactNode }) {
  return (
    <section className="rx-surface border rx-line rx-radius p-container grid gap-group md:grid-cols-[1fr_auto] items-center">
      <div className="flex flex-col gap-default">
        <p className="text-label rx-muted">Rerunix is a skill checker engine.</p>
        <h1 className="text-display">{title}</h1>
        <p className="text-body rx-muted rx-measure">{line}</p>
        {children}
      </div>
      {image && <img src={image} alt="" className="rx-art max-w-full rx-radius" />}
    </section>
  );
}
