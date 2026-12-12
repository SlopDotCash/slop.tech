import { type ComponentProps, createContext, type KeyboardEvent, use, useId, useState } from "react";
import { cn, focusRing } from "../lib/cn.ts";

type AccordionType = "single" | "multiple";

type AccordionContextValue = {
  baseId: string;
  openValues: readonly string[];
  toggle: (value: string) => void;
};

type AccordionItemContextValue = {
  value: string;
  open: boolean;
  disabled: boolean;
};

const AccordionContext = createContext<AccordionContextValue | null>(null);
const AccordionItemContext = createContext<AccordionItemContextValue | null>(null);

const useAccordionContext = () => {
  const ctx = use(AccordionContext);
  if (!ctx) throw new Error("Accordion parts must be rendered inside <Accordion>.");
  return ctx;
};

const useAccordionItemContext = () => {
  const ctx = use(AccordionItemContext);
  if (!ctx) throw new Error("AccordionTrigger and AccordionContent must be rendered inside <AccordionItem>.");
  return ctx;
};

const safeKey = (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, "_");
const toList = (value?: string | readonly string[]): readonly string[] =>
  value === undefined ? [] : typeof value === "string" ? (value ? [value] : []) : value;

export type AccordionProps = Omit<ComponentProps<"div">, "defaultValue"> & {
  /** Whether one section or multiple sections may be open at once. */
  type?: AccordionType;
  /** Allows collapsing the currently open section in `single` mode. */
  collapsible?: boolean;
  /** Controlled open item value(s). */
  value?: string | readonly string[];
  /** Initial open item value(s) when uncontrolled. */
  defaultValue?: string | readonly string[];
  /** Called with the updated list of open item values. */
  onValueChange?: (value: readonly string[]) => void;
};

export type AccordionItemProps = ComponentProps<"div"> & {
  /** Unique key identifying this section. */
  value: string;
  /** Prevents expanding or collapsing this item. */
  disabled?: boolean;
};

export type AccordionTriggerProps = ComponentProps<"button">;
export type AccordionContentProps = ComponentProps<"div">;

/** A vertical stack of collapsible sections with arrow-key navigation across headers. */
export function Accordion({
  type = "single",
  collapsible = true,
  value,
  defaultValue,
  onValueChange,
  onKeyDown,
  className,
  children,
  ...props
}: AccordionProps) {
  const baseId = useId();
  const [uncontrolled, setUncontrolled] = useState<readonly string[]>(() => toList(defaultValue));
  const openValues = value !== undefined ? toList(value) : uncontrolled;

  const toggle = (itemValue: string) => {
    const isOpen = openValues.includes(itemValue);
    let next: readonly string[];
    if (type === "single") {
      next = isOpen ? (collapsible ? [] : openValues) : [itemValue];
    } else {
      next = isOpen ? openValues.filter((entry) => entry !== itemValue) : [...openValues, itemValue];
    }
    if (value === undefined) setUncontrolled(next);
    onValueChange?.(next);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const triggers = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-accordion-trigger]:not(:disabled)")];
    if (triggers.length === 0) return;
    const active = document.activeElement instanceof HTMLButtonElement ? triggers.indexOf(document.activeElement) : -1;
    if (active < 0) return;
    let nextIndex = active;
    if (event.key === "ArrowDown") nextIndex = (active + 1) % triggers.length;
    else if (event.key === "ArrowUp") nextIndex = (active - 1 + triggers.length) % triggers.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = triggers.length - 1;
    event.preventDefault();
    triggers[nextIndex]?.focus();
  };

  return (
    <AccordionContext value={{ baseId, openValues, toggle }}>
      <div onKeyDown={handleKeyDown} className={cn("divide-y divide-border rounded-lg border border-border bg-card", className)} {...props}>
        {children}
      </div>
    </AccordionContext>
  );
}

/** One section inside an `Accordion`, holding an `AccordionTrigger` and an `AccordionContent`. */
export function AccordionItem({ value, disabled = false, className, children, ...props }: AccordionItemProps) {
  const { openValues } = useAccordionContext();
  const open = openValues.includes(value);
  return (
    <AccordionItemContext value={{ value, open, disabled }}>
      <div data-state={open ? "open" : "closed"} className={cn("flex flex-col", className)} {...props}>
        {children}
      </div>
    </AccordionItemContext>
  );
}

/** The heading button that expands or collapses its `AccordionItem`. */
export function AccordionTrigger({ className, disabled, onClick, children, ...props }: AccordionTriggerProps) {
  const { baseId, toggle } = useAccordionContext();
  const item = useAccordionItemContext();
  const key = safeKey(item.value);
  const off = Boolean(disabled || item.disabled);

  const handleClick: ComponentProps<"button">["onClick"] = (event) => {
    onClick?.(event);
    if (event.defaultPrevented || off) return;
    toggle(item.value);
  };

  return (
    <button
      type="button"
      id={`${baseId}-trigger-${key}`}
      data-accordion-trigger=""
      data-state={item.open ? "open" : "closed"}
      aria-expanded={item.open}
      aria-controls={`${baseId}-content-${key}`}
      disabled={off}
      onClick={handleClick}
      className={cn(
        focusRing,
        "flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium text-foreground transition-colors duration-fast hover:bg-muted/60 disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <span className="min-w-0 flex-1">{children}</span>
      <svg
        aria-hidden
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-fast", item.open && "rotate-180")}
      >
        <path d="m4 6 4 4 4-4" />
      </svg>
    </button>
  );
}

/** The collapsible content region of an `AccordionItem`. */
export function AccordionContent({ className, children, ...props }: AccordionContentProps) {
  const { baseId } = useAccordionContext();
  const item = useAccordionItemContext();
  const key = safeKey(item.value);

  if (!item.open) return null;

  return (
    <div
      role="region"
      id={`${baseId}-content-${key}`}
      aria-labelledby={`${baseId}-trigger-${key}`}
      data-state="open"
      className={cn("px-4 pt-1 pb-4 text-sm text-foreground", className)}
      {...props}
    >
      {children}
    </div>
  );
}
