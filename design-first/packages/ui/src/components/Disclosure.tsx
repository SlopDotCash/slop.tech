import { type ComponentProps, type ReactNode, useId, useState } from "react";
import { cn, focusRing } from "../lib/cn.ts";

export type DisclosureProps = Omit<ComponentProps<"div">, "children"> & {
  /** The visible trigger label that toggles the hidden content. */
  summary: ReactNode;
  /** Controlled open state. */
  open?: boolean;
  /** Initial open state when uncontrolled. */
  defaultOpen?: boolean;
  /** Called when the user expands or collapses the section. */
  onOpenChange?: (open: boolean) => void;
  /** Disables toggling. */
  disabled?: boolean;
  /** Content revealed while open. */
  children?: ReactNode;
};

/** A single expandable section for secondary details such as logs, files, or older history. */
export function Disclosure({
  summary,
  open,
  defaultOpen = false,
  onOpenChange,
  disabled = false,
  className,
  children,
  ...props
}: DisclosureProps) {
  const triggerId = useId();
  const panelId = useId();
  const [uncontrolled, setUncontrolled] = useState(defaultOpen);
  const isOpen = open ?? uncontrolled;

  const toggle = () => {
    if (disabled) return;
    const next = !isOpen;
    if (open === undefined) setUncontrolled(next);
    onOpenChange?.(next);
  };

  return (
    <div data-state={isOpen ? "open" : "closed"} className={cn("flex flex-col", className)} {...props}>
      <button
        type="button"
        id={triggerId}
        aria-expanded={isOpen}
        aria-controls={panelId}
        disabled={disabled}
        onClick={toggle}
        className={cn(
          focusRing,
          "inline-flex w-fit cursor-pointer items-center gap-2 rounded-sm py-1 text-sm font-medium text-muted-foreground transition-colors duration-fast hover:text-foreground disabled:pointer-events-none disabled:opacity-50",
        )}
      >
        <svg
          aria-hidden
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cn("size-3.5 shrink-0 transition-transform duration-fast", isOpen && "rotate-90")}
        >
          <path d="m6 4 4 4-4 4" />
        </svg>
        <span>{summary}</span>
      </button>
      {isOpen ? (
        <div id={panelId} role="region" aria-labelledby={triggerId} className="pt-2">
          {children}
        </div>
      ) : null}
    </div>
  );
}
