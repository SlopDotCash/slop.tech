import { type ComponentProps, createContext, type KeyboardEvent, use, useId, useState } from "react";
import { cn, focusRing } from "../lib/cn.ts";

type TabsVariant = "underline" | "segmented";
type TabsOrientation = "horizontal" | "vertical";

type TabsContextValue = {
  baseId: string;
  value: string;
  onSelect: (next: string) => void;
  variant: TabsVariant;
  orientation: TabsOrientation;
};

const TabsContext = createContext<TabsContextValue | null>(null);

const useTabsContext = () => {
  const ctx = use(TabsContext);
  if (!ctx) throw new Error("Tabs parts must be rendered inside <Tabs>.");
  return ctx;
};

const safeKey = (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, "_");

export type TabsProps = Omit<ComponentProps<"div">, "defaultValue"> & {
  /** Controlled active tab value. */
  value?: string;
  /** Initial active tab value when uncontrolled. */
  defaultValue?: string;
  /** Called when the user activates another tab. */
  onValueChange?: (value: string) => void;
  /** Visual style for the tab strip. */
  variant?: TabsVariant;
  /** Keyboard navigation axis. */
  orientation?: TabsOrientation;
};

export type TabsListProps = ComponentProps<"div">;

export type TabsTriggerProps = ComponentProps<"button"> & {
  /** Value identifying the tab and its matching `TabsContent`. */
  value: string;
};

export type TabsContentProps = ComponentProps<"div"> & {
  /** Value matching the `TabsTrigger` that reveals this panel. */
  value: string;
};

/** Switches between sibling views in place: holds a `TabsList` and one or more `TabsContent` panels. */
export function Tabs({
  value,
  defaultValue = "",
  onValueChange,
  variant = "underline",
  orientation = "horizontal",
  className,
  children,
  ...props
}: TabsProps) {
  const baseId = useId();
  const [uncontrolled, setUncontrolled] = useState(defaultValue);
  const current = value ?? uncontrolled;

  const onSelect = (next: string) => {
    if (value === undefined) setUncontrolled(next);
    onValueChange?.(next);
  };

  return (
    <TabsContext value={{ baseId, value: current, onSelect, variant, orientation }}>
      <div
        data-orientation={orientation}
        className={cn("flex flex-col gap-3", orientation === "vertical" && "flex-row items-start", className)}
        {...props}
      >
        {children}
      </div>
    </TabsContext>
  );
}

/** The row (or column) of `TabsTrigger` buttons with roving arrow-key navigation. */
export function TabsList({ className, onKeyDown, ...props }: TabsListProps) {
  const { variant, orientation } = useTabsContext();

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    const prevKey = orientation === "vertical" ? "ArrowUp" : "ArrowLeft";
    const nextKey = orientation === "vertical" ? "ArrowDown" : "ArrowRight";
    if (![prevKey, nextKey, "Home", "End"].includes(event.key)) return;
    const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)')];
    if (tabs.length === 0) return;
    const active = document.activeElement instanceof HTMLButtonElement ? tabs.indexOf(document.activeElement) : -1;
    let nextIndex = active;
    if (event.key === nextKey) nextIndex = active < 0 ? 0 : (active + 1) % tabs.length;
    else if (event.key === prevKey) nextIndex = active < 0 ? tabs.length - 1 : (active - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    event.preventDefault();
    const target = tabs[nextIndex];
    if (target) {
      target.focus();
      target.click();
    }
  };

  return (
    <div
      role="tablist"
      aria-orientation={orientation}
      onKeyDown={handleKeyDown}
      className={cn(
        "inline-flex max-w-full overflow-x-auto",
        orientation === "vertical" ? "flex-col items-stretch" : "items-center",
        variant === "underline"
          ? orientation === "vertical"
            ? "gap-1 border-r border-border pr-1"
            : "gap-1 border-b border-border"
          : "gap-1 rounded-md bg-muted p-1",
        className,
      )}
      {...props}
    />
  );
}

/** One tab button inside `TabsList`. */
export function TabsTrigger({ value, disabled = false, onClick, className, ...props }: TabsTriggerProps) {
  const ctx = useTabsContext();
  const selected = ctx.value === value;
  const key = safeKey(value);

  const handleClick: ComponentProps<"button">["onClick"] = (event) => {
    onClick?.(event);
    if (event.defaultPrevented || disabled) return;
    ctx.onSelect(value);
  };

  return (
    <button
      type="button"
      role="tab"
      id={`${ctx.baseId}-tab-${key}`}
      aria-selected={selected}
      aria-controls={`${ctx.baseId}-panel-${key}`}
      tabIndex={selected ? 0 : -1}
      data-state={selected ? "active" : "inactive"}
      disabled={disabled}
      onClick={handleClick}
      className={cn(
        focusRing,
        "inline-flex cursor-pointer items-center justify-center gap-1.5 text-sm font-medium whitespace-nowrap transition-colors duration-fast disabled:pointer-events-none disabled:opacity-50",
        ctx.variant === "underline"
          ? cn(
              "-mb-px border-b-2 px-3 py-2",
              selected
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )
          : cn(
              "rounded-sm px-2.5 py-1",
              selected
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            ),
        className,
      )}
      {...props}
    />
  );
}

/** The panel shown while its matching `TabsTrigger` is active. */
export function TabsContent({ value, className, ...props }: TabsContentProps) {
  const ctx = useTabsContext();
  const selected = ctx.value === value;
  const key = safeKey(value);

  if (!selected) return <div role="tabpanel" id={`${ctx.baseId}-panel-${key}`} aria-labelledby={`${ctx.baseId}-tab-${key}`} hidden />;

  return (
    <div
      role="tabpanel"
      id={`${ctx.baseId}-panel-${key}`}
      aria-labelledby={`${ctx.baseId}-tab-${key}`}
      tabIndex={0}
      data-state="active"
      className={cn(focusRing, "min-w-0 rounded-md", className)}
      {...props}
    />
  );
}
