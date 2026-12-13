import {
  type ComponentProps,
  createContext,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  use,
  useId,
  useRef,
  useState,
} from "react";
import { Slot } from "@radix-ui/react-slot";
import { cn } from "../lib/cn.ts";

type PopoverAlign = "start" | "center" | "end";
type PopoverSide = "top" | "bottom";

type PopoverContextValue = {
  open: boolean;
  setOpen: (next: boolean) => void;
  contentId: string;
  containerRef: RefObject<HTMLDivElement | null>;
  triggerRef: RefObject<HTMLElement | null>;
};

const PopoverContext = createContext<PopoverContextValue | null>(null);

const usePopoverContext = () => {
  const ctx = use(PopoverContext);
  if (!ctx) throw new Error("Popover parts must be rendered inside <Popover>.");
  return ctx;
};

export type PopoverProps = {
  /** Controlled open state. */
  open?: boolean;
  /** Initial open state when uncontrolled. */
  defaultOpen?: boolean;
  /** Called when the popover opens or closes. */
  onOpenChange?: (open: boolean) => void;
  /** Holds a `PopoverTrigger` and a `PopoverContent`. */
  children?: ReactNode;
};

export type PopoverTriggerProps = ComponentProps<"button"> & {
  /** Renders the child element as the trigger instead of wrapping it in a button. */
  asChild?: boolean;
};

export type PopoverCloseProps = ComponentProps<"button"> & {
  /** Renders the child element as the close control. */
  asChild?: boolean;
};

export type PopoverContentProps = ComponentProps<"div"> & {
  /** Horizontal alignment relative to the trigger. */
  align?: PopoverAlign;
  /** Vertical placement relative to the trigger. */
  side?: PopoverSide;
};

const alignClasses: Record<PopoverAlign, string> = {
  start: "left-0",
  center: "left-1/2 -translate-x-1/2",
  end: "right-0",
};

const sideClasses: Record<PopoverSide, string> = {
  bottom: "top-full mt-1.5",
  top: "bottom-full mb-1.5",
};

/** A floating surface anchored to a trigger: holds a `PopoverTrigger` and a `PopoverContent`. */
export function Popover({ open, defaultOpen = false, onOpenChange, children }: PopoverProps) {
  const contentId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement>(null);
  const [uncontrolled, setUncontrolled] = useState(defaultOpen);
  const isOpen = open ?? uncontrolled;

  const setOpen = (next: boolean) => {
    if (open === undefined) setUncontrolled(next);
    onOpenChange?.(next);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!isOpen || event.defaultPrevented || event.key !== "Escape") return;
    event.preventDefault();
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <PopoverContext value={{ open: isOpen, setOpen, contentId, containerRef, triggerRef }}>
      <div ref={containerRef} onKeyDown={handleKeyDown} className="relative inline-flex">
        {children}
      </div>
    </PopoverContext>
  );
}

/** Toggles the `PopoverContent`; pass `asChild` to use a `Button`. */
export function PopoverTrigger({ asChild = false, onClick, ...props }: PopoverTriggerProps) {
  const { open, setOpen, contentId, triggerRef } = usePopoverContext();
  const Comp = asChild ? Slot : "button";

  return (
    <Comp
      ref={(node: HTMLElement | null) => {
        triggerRef.current = node;
      }}
      {...(asChild ? {} : { type: "button" as const })}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? contentId : undefined}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) setOpen(!open);
      }}
      {...props}
    />
  );
}

/** Closes the `Popover`; pass `asChild` to use a `Button`. */
export function PopoverClose({ asChild = false, onClick, ...props }: PopoverCloseProps) {
  const { setOpen, triggerRef } = usePopoverContext();
  const Comp = asChild ? Slot : "button";

  return (
    <Comp
      {...(asChild ? {} : { type: "button" as const })}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          setOpen(false);
          triggerRef.current?.focus();
        }
      }}
      {...props}
    />
  );
}

/** The floating panel revealed when the `Popover` is open; Escape or clicking outside dismisses it. */
export function PopoverContent({
  align = "start",
  side = "bottom",
  className,
  children,
  ...props
}: PopoverContentProps) {
  const { open, setOpen, contentId, containerRef } = usePopoverContext();

  if (!open) return null;

  const bindDismiss = (node: HTMLDivElement | null) => {
    if (!node) return;
    const dismissOutside = (event: Event) => {
      const path = event.composedPath();
      if (containerRef.current && !path.includes(containerRef.current) && !path.includes(node)) {
        setOpen(false);
      }
    };
    node.ownerDocument.addEventListener("pointerdown", dismissOutside);
    node.ownerDocument.addEventListener("focusin", dismissOutside);
    return () => {
      node.ownerDocument.removeEventListener("pointerdown", dismissOutside);
      node.ownerDocument.removeEventListener("focusin", dismissOutside);
    };
  };

  return (
    <div
      ref={bindDismiss}
      id={contentId}
      role="dialog"
      tabIndex={-1}
      className={cn(
        "absolute z-50 min-w-56 rounded-lg border border-border bg-popover p-4 text-popover-foreground shadow-md outline-none",
        alignClasses[align],
        sideClasses[side],
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
