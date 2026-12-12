import type { ComponentProps, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn, focusRing } from "../lib/cn.ts";

const toastVariants = cva(
  "pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border px-4 py-3 text-sm shadow-md",
  {
    variants: {
      variant: {
        default: "border-primary bg-primary text-primary-foreground",
        info: "border-info/40 bg-popover text-popover-foreground",
        success: "border-ok/40 bg-popover text-popover-foreground",
        warning: "border-warn/40 bg-popover text-popover-foreground",
        danger: "border-destructive/40 bg-popover text-popover-foreground",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

const indicatorColor = {
  default: null,
  info: "bg-info",
  success: "bg-ok",
  warning: "bg-warn",
  danger: "bg-destructive",
} as const;

export type ToastProps = Omit<ComponentProps<"div">, "title"> &
  VariantProps<typeof toastVariants> & {
    /** Main notification text. */
    title?: ReactNode;
    /** Optional supporting detail beneath the title. */
    description?: ReactNode;
    /** Optional inline action such as an undo button. */
    action?: ReactNode;
    /** Called when the user activates the dismiss button. */
    onDismiss?: () => void;
    /** Accessible name for the dismiss button. */
    dismissLabel?: string;
  };

/** A transient notification announced via an accessible live region; `warning` and `danger` interrupt with `role="alert"`. */
export function Toast({
  variant = "default",
  title,
  description,
  action,
  onDismiss,
  dismissLabel = "Dismiss notification",
  className,
  children,
  ...props
}: ToastProps) {
  const tone = variant ?? "default";
  const urgent = tone === "warning" || tone === "danger";
  const dot = indicatorColor[tone];

  return (
    <div
      role={urgent ? "alert" : "status"}
      aria-live={urgent ? "assertive" : "polite"}
      aria-atomic="true"
      className={cn(toastVariants({ variant: tone }), className)}
      {...props}
    >
      {dot ? <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", dot)} /> : null}
      <div className="min-w-0 flex-1">
        {title ? <p className="font-medium">{title}</p> : null}
        {description ? (
          <p className={cn("mt-0.5 text-xs", tone === "default" ? "text-primary-foreground/85" : "text-muted-foreground")}>
            {description}
          </p>
        ) : null}
        {children}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
      {onDismiss ? (
        <button
          type="button"
          aria-label={dismissLabel}
          onClick={onDismiss}
          className={cn(
            focusRing,
            "inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm opacity-80 transition-opacity hover:opacity-100",
          )}
        >
          <svg aria-hidden viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="size-3.5">
            <path d="m3 3 10 10M13 3 3 13" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}
