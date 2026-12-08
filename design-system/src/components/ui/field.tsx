/**
 * Field. A label, control, hint and error laid out together.
 *
 * From shadcn/ui (new-york-v4, MIT), carried by the schemes whose inventory names it.
 * Reads the shadcn variables, which theme.css maps onto the scheme's semantic tokens, and the
 * radius, shadow and text scale that shadcn.css maps onto the scheme's tokens. Dark mode comes
 * from the tokens, so no dark: classes.
 */
"use client";

import { useMemo } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../../lib/utils";

import { Label } from "./label";
import { Separator } from "./separator";

function FieldSet({ className, ...props }: React.ComponentProps<"fieldset">) {
  return (
    <fieldset
      data-slot="field-set"
      className={cn(
        "flex flex-col gap-[var(--field-set-gap)]",
        "has-[>[data-slot=checkbox-group]]:gap-[var(--field-set-gap-2)] has-[>[data-slot=radio-group]]:gap-[var(--field-set-gap-2)]",
        className,
      )}
      {...props}
    />
  );
}

function FieldLegend({
  className,
  variant = "legend",
  ...props
}: React.ComponentProps<"legend"> & { variant?: "legend" | "label" }) {
  return (
    <legend
      data-slot="field-legend"
      data-variant={variant}
      className={cn(
        "mb-[var(--field-legend-margin-bottom)] [font-weight:var(--field-legend-font-weight)]",
        "data-[variant=legend]:text-[length:var(--field-legend-font-size)]/[var(--field-legend-line-height)]",
        "data-[variant=label]:text-[length:var(--field-legend-font-size)]/[var(--field-legend-line-height)]",
        className,
      )}
      {...props}
    />
  );
}

function FieldGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="field-group"
      className={cn(
        "group/field-group @container/field-group flex w-full flex-col gap-[var(--field-group-gap)] data-[slot=checkbox-group]:gap-[var(--field-group-gap-2)] data-[slot=checkbox-group]:[&>[data-slot=field]]:min-h-[var(--field-group-hit-area)] [&>[data-slot=field-group]]:gap-[var(--field-group-gap-3)]",
        className,
      )}
      {...props}
    />
  );
}

const fieldVariants = cva(
  "group/field flex w-full gap-[var(--field-gap)] data-[invalid=true]:text-[color:var(--field-label-invalid)]",
  {
    variants: {
      orientation: {
        vertical: ["flex-col [&>*]:w-full [&>.sr-only]:w-auto"],
        horizontal: [
          "flex-row items-center",
          "[&>[data-slot=field-label]]:flex-auto",
          "has-[>[data-slot=field-content]]:items-start has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px",
        ],
        responsive: [
          "flex-col @md/field-group:flex-row @md/field-group:items-center [&>*]:w-full @md/field-group:[&>*]:w-auto [&>.sr-only]:w-auto",
          "@md/field-group:[&>[data-slot=field-label]]:flex-auto",
          "@md/field-group:has-[>[data-slot=field-content]]:items-start @md/field-group:has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px",
        ],
      },
    },
    defaultVariants: {
      orientation: "vertical",
    },
  },
);

function Field({
  className,
  orientation = "vertical",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof fieldVariants>) {
  return (
    <div
      role="group"
      data-slot="field"
      data-orientation={orientation}
      className={cn(fieldVariants({ orientation }), className)}
      {...props}
    />
  );
}

function FieldContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="field-content"
      className={cn("group/field-content flex flex-1 flex-col gap-[var(--field-content-gap)] leading-snug", className)}
      {...props}
    />
  );
}

function FieldLabel({ className, ...props }: React.ComponentProps<typeof Label>) {
  return (
    <Label
      data-slot="field-label"
      className={cn(
        "group/field-label peer/field-label flex w-fit gap-[var(--field-label-gap)] leading-snug group-data-[disabled=true]/field:text-[color:var(--field-label-disabled-text)]",
        "has-[>[data-slot=field]]:w-full has-[>[data-slot=field]]:flex-col has-[>[data-slot=field]]:rounded-[var(--field-label-radius)] has-[>[data-slot=field]]:border-[length:var(--field-label-border-width)] has-[>[data-slot=field]]:border-[color:var(--field-label-border)] [&>*]:data-[slot=field]:p-[var(--field-label-padding)]",
        "has-data-[state=checked]:border-[color:var(--field-label-border-checked)] has-data-[state=checked]:bg-[color:var(--field-label-background-checked)]",
        className,
      )}
      {...props}
    />
  );
}

function FieldTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="field-label"
      className={cn(
        "flex w-fit items-center gap-[var(--field-label-gap)] text-[length:var(--field-label-font-size)]/[var(--field-label-line-height)] leading-snug [font-weight:var(--field-label-font-weight)] group-data-[disabled=true]/field:text-[color:var(--field-label-disabled-text)]",
        className,
      )}
      {...props}
    />
  );
}

function FieldDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="field-description"
      className={cn(
        "text-[length:var(--field-description-font-size)]/[var(--field-description-line-height)] leading-normal [font-weight:var(--field-description-font-weight)] text-[color:var(--field-description-label)] group-has-[[data-orientation=horizontal]]/field:text-balance",
        "last:mt-0 nth-last-2:-mt-[var(--field-description-margin-top)] [[data-variant=legend]+&]:-mt-[var(--field-description-legend-margin-top)]",
        "[&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-[color:var(--field-description-label-2)]",
        className,
      )}
      {...props}
    />
  );
}

function FieldSeparator({
  children,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  children?: React.ReactNode;
}) {
  return (
    <div
      data-slot="field-separator"
      data-content={!!children}
      className={cn(
        "relative -my-[var(--field-separator-margin-y)] h-5 text-[length:var(--field-separator-font-size)]/[var(--field-separator-line-height)] group-data-[variant=outline]/field-group:-mb-[var(--field-separator-margin-y)]",
        className,
      )}
      {...props}
    >
      <Separator className="absolute inset-0 top-1/2" />
      {children && (
        <span
          className="relative mx-auto block w-fit bg-[color:var(--field-separator-content-background)] px-[var(--field-separator-content-padding-x)] text-[color:var(--field-separator-content-label)]"
          data-slot="field-separator-content"
        >
          {children}
        </span>
      )}
    </div>
  );
}

function FieldError({
  className,
  children,
  errors,
  ...props
}: React.ComponentProps<"div"> & {
  errors?: Array<{ message?: string } | undefined>;
}) {
  const content = useMemo(() => {
    if (children) {
      return children;
    }

    if (!errors?.length) {
      return null;
    }

    const uniqueErrors = [...new Map(errors.map((error) => [error?.message, error])).values()];

    if (uniqueErrors?.length == 1) {
      return uniqueErrors[0]?.message;
    }

    return (
      <ul className="ml-[var(--field-error-indent)] flex list-disc flex-col gap-[var(--field-gap-2)]">
        {uniqueErrors.map((error, index) => error?.message && <li key={index}>{error.message}</li>)}
      </ul>
    );
  }, [children, errors]);

  if (!content) {
    return null;
  }

  return (
    <div
      role="alert"
      data-slot="field-error"
      className={cn(
        "text-[length:var(--field-error-font-size)]/[var(--field-error-line-height)] [font-weight:var(--field-error-font-weight)] text-[color:var(--field-error-label)]",
        className,
      )}
      {...props}
    >
      {content}
    </div>
  );
}

export {
  Field,
  FieldLabel,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldContent,
  FieldTitle,
};
