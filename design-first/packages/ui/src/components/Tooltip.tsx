import { type ComponentProps, createContext, type KeyboardEvent, type ReactNode, use, useId, useState } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cn } from "../lib/cn.ts";

type TooltipSide = "top" | "bottom" | "left" | "right";

type TooltipContextValue = {
  open: boolean;
  setOpen: (next: boolean) => void;
  tooltipId: string;
};

const TooltipContext = createContext<TooltipContextValue | null>(null);

const useTooltipContext = () => {
  const ctx = use(TooltipContext);
  if (!ctx) throw new Error("TooltipTrigger and TooltipContent must be rendered inside <Tooltip>.");
  return ctx;
};

export type TooltipProviderProps = {
  /** Descendant tooltips. */
  children?: ReactNode;
};

export type TooltipProps = {
  /** Controlled open state. */
  open?: boolean;
  /** Initial open state when uncontrolled. */
  defaultOpen?: boolean;
  /** Called when the tooltip opens or closes. */
  onOpenChange?: (open: boolean) => void;
  /** Holds a `TooltipTrigger` and a `TooltipContent`. */
  children?: ReactNode;
};

export type TooltipTriggerProps = ComponentProps<"button"> & {
  /** Renders the child element as the trigger instead of wrapping it in a button. */
  asChild?: boolean;
};

export type TooltipContentProps = ComponentProps<"span"> & {
  /** Edge of the trigger along which the tooltip floats. */
  side?: TooltipSide;
};

const sideClasses: Record<TooltipSide, string> = {
  top: "bottom-full left-1/2 mb-1.5 -translate-x-1/2",
  bottom: "top-full left-1/2 mt-1.5 -translate-x-1/2",
  left: "right-full top-1/2 mr-1.5 -translate-y-1/2",
  right: "left-full top-1/2 ml-1.5 -translate-y-1/2",
};

/** Optional provider wrapper for grouping tooltips. */
export function TooltipProvider({ children }: TooltipProviderProps) {
  return <>{children}</>;
}

/** A short hover- and focus-revealed hint: holds a `TooltipTrigger` and a `TooltipContent`. */
export function Tooltip({ open, defaultOpen = false, onOpenChange, children }: TooltipProps) {
  const tooltipId = useId();
  const [uncontrolled, setUncontrolled] = useState(defaultOpen);
  const isOpen = open ?? uncontrolled;

  const setOpen = (next: boolean) => {
    if (open === undefined) setUncontrolled(next);
    onOpenChange?.(next);
  };

  return (
    <TooltipContext value={{ open: isOpen, setOpen, tooltipId }}>
      <span className="relative inline-flex">{children}</span>
    </TooltipContext>
  );
}

/** The interactive control that reveals `TooltipContent` on hover or keyboard focus. */
export function TooltipTrigger({
  asChild = false,
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
  onKeyDown,
  ...props
}: TooltipTriggerProps) {
  const { open, setOpen, tooltipId } = useTooltipContext();
  const Comp = asChild ? Slot : "button";

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    onKeyDown?.(event);
    if (event.key === "Escape" && open) setOpen(false);
  };

  return (
    <Comp
      {...(asChild ? {} : { type: "button" as const })}
      aria-describedby={open ? tooltipId : undefined}
      onMouseEnter={(event) => {
        onMouseEnter?.(event);
        setOpen(true);
      }}
      onMouseLeave={(event) => {
        onMouseLeave?.(event);
        setOpen(false);
      }}
      onFocus={(event) => {
        onFocus?.(event);
        setOpen(true);
      }}
      onBlur={(event) => {
        onBlur?.(event);
        setOpen(false);
      }}
      onKeyDown={handleKeyDown}
      {...props}
    />
  );
}

/** The floating tooltip text linked to its trigger through `aria-describedby`. */
export function TooltipContent({ side = "top", className, children, ...props }: TooltipContentProps) {
  const { open, tooltipId } = useTooltipContext();
  if (!open) return null;

  return (
    <span
      role="tooltip"
      id={tooltipId}
      className={cn(
        "pointer-events-none absolute z-50 rounded-md bg-primary px-2.5 py-1 text-xs font-medium whitespace-nowrap text-primary-foreground shadow-md",
        sideClasses[side],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
