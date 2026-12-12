import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/cn.ts";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap",
  {
    variants: {
      variant: {
        neutral: "border-border bg-muted text-foreground",
        info: "border-info/40 bg-info/15 text-foreground",
        success: "border-ok/40 bg-ok/15 text-foreground",
        warning: "border-warn/40 bg-warn/15 text-foreground",
        danger: "border-destructive/40 bg-destructive/15 text-foreground",
      },
      size: {
        sm: "px-2 py-0.5 text-xs leading-4",
        md: "px-2.5 py-0.5 text-xs leading-5",
      },
    },
    defaultVariants: { variant: "neutral", size: "sm" },
  },
);

const dotColor = {
  neutral: "bg-muted-foreground",
  info: "bg-info",
  success: "bg-ok",
  warning: "bg-warn",
  danger: "bg-destructive",
} as const;

export type BadgeProps = ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & {
    /** Shows a small status dot beside the label. */
    dot?: boolean;
  };

/** A compact status mark; color conveys state while text carries the accessible label. */
export function Badge({ variant = "neutral", size, dot = false, className, children, ...props }: BadgeProps) {
  const tone = variant ?? "neutral";
  return (
    <span className={cn(badgeVariants({ variant: tone, size }), className)} {...props}>
      {dot ? <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", dotColor[tone])} /> : null}
      {children}
    </span>
  );
}
