/**
 * Label: a short state on a docs page, such as "In Accessible first" or "Left out". A base form: the
 * composites that show a state extend it, and the page's :label directive draws it. It is the
 * scheme's Badge, used through its tone prop only, so each scheme draws it in its own tokens.
 *
 * In a page: :label[In Accessible first]{tone="info"}
 */
import * as React from "react";
import { Badge, type BadgeProps } from "../../../../src/components/ui/badge";

export type LabelProps = {
  tone?: BadgeProps["tone"];
  children: React.ReactNode;
};

export default function Label({ tone = "neutral", children }: LabelProps) {
  return (
    <Badge tone={tone} data-composite="label">
      {children}
    </Badge>
  );
}
