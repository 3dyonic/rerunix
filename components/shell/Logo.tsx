/* eslint-disable @next/next/no-img-element */
/** Yonatan's unicorn mark, from the Figma component "Rerunix logo". */
export function Logo({ size = "default" }: { size?: "small" | "default" | "large" }) {
  return (
    <img
      src="/logo.png"
      alt=""
      className={size === "large" ? "size-[var(--size-control-default)] rx-radius-control" : size === "small" ? "size-[var(--space-gap-group)] rx-radius-control" : "size-[var(--size-control-compact)] rx-radius-control"}
    />
  );
}
