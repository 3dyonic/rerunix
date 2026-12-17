import Link from "next/link";
import { plural } from "@/lib/format";
import type { RatingLoop } from "@/src/api/schema";
import { chatRatings } from "@/src/core/pair-preference";

/**
 * The ratings given on the chat card, one tap per pair and blind, shown on the job page so the two places agree.
 * Hidden until at least one pair has a rating from the card.
 */
export function ChatRatings({ loop, name }: { loop: RatingLoop | null | undefined; name: (skillId: string) => string }) {
  if (!loop) return null;
  const { rated, total, rows } = chatRatings(loop);
  if (rated === 0) return null;
  const waiting = loop.pairs.filter((p) => !p.done).length;
  return (
    <section aria-label="Your ratings from chat" className="flex flex-col gap-tight">
      <p className="text-caption rx-muted">Your ratings from chat · blind, one per pair</p>
      <h2 className="text-title">
        {rated} of {plural(total, "pair")} rated in chat
      </h2>
      <ul className="flex flex-col gap-map-x1">
        {rows.map((r) => (
          <li key={r.skillId} className="text-body">
            {name(r.skillId)}: {r.sentence.charAt(0).toLowerCase() + r.sentence.slice(1)}
          </li>
        ))}
      </ul>
      <p className="text-caption rx-muted">
        Rated on the chat card, one tap per pair, without knowing which side had the skill.{" "}
        {waiting > 0 ? (
          <>
            The ranking still waits for the line-by-line rating:{" "}
            <Link href="#rate" className="rx-link underline underline-offset-4">
              Rate {plural(waiting, "pair")}
            </Link>
            .
          </>
        ) : (
          "The line-by-line rating is done too."
        )}
      </p>
    </section>
  );
}
