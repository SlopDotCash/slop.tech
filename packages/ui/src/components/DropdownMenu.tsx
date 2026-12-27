import {
  type ComponentProps,
  createContext,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  use,
  useCallback,
  useId,
  useRef,
  useState,
} from "react";
import { Slot } from "@radix-ui/react-slot";
import { cn, focusRing } from "../lib/cn.ts";

type MenuAlign = "start" | "end";
type MenuSide = "top" | "bottom";
type OpenFocus = "first" | "last" | "none";

type DropdownMenuContextValue = {
  open: boolean;
  setOpen: (next: boolean, focus?: OpenFocus) => void;
  focusTargetRef: RefObject<OpenFocus>;
  menuId: string;
  triggerId: string;
  containerRef: RefObject<HTMLDivElement | null>;
  triggerRef: RefObject<HTMLElement | null>;
};

const DropdownMenuContext = createContext<DropdownMenuContextValue | null>(null);

const useDropdownMenuContext = () => {
  const ctx = use(DropdownMenuContext);
  if (!ctx) throw new Error("DropdownMenu parts must be rendered inside <DropdownMenu>.");
  return ctx;
};

export type DropdownMenuProps = {
  /** Controlled open state. */
  open?: boolean;
  /** Initial open state when uncontrolled. */
  defaultOpen?: boolean;
  /** Called when the menu opens or closes. */
  onOpenChange?: (open: boolean) => void;
  /** Holds a `DropdownMenuTrigger` and a `DropdownMenuContent`. */
  children?: ReactNode;
};

export type DropdownMenuTriggerProps = ComponentProps<"button"> & {
  /** Renders the child element as the trigger instead of wrapping it in a button. */
  asChild?: boolean;
};

export type DropdownMenuContentProps = ComponentProps<"div"> & {
  /** Horizontal alignment relative to the trigger. */
  align?: MenuAlign;
  /** Vertical placement relative to the trigger. */
  side?: MenuSide;
};

export type DropdownMenuItemProps = ComponentProps<"button"> & {
  /** Visual emphasis for destructive menu actions. */
  variant?: "default" | "destructive";
  /** Called when the item is chosen; call `preventDefault()` to keep the menu open. */
  onSelect?: (event: { preventDefault: () => void }) => void;
};

export type DropdownMenuCheckboxItemProps = Omit<ComponentProps<"button">, "onChange"> & {
  /** Whether this menu option is currently checked. */
  checked?: boolean;
  /** Called with the toggled checked state. */
  onCheckedChange?: (checked: boolean) => void;
};

export type DropdownMenuLabelProps = ComponentProps<"div">;
export type DropdownMenuSeparatorProps = ComponentProps<"div">;

const alignClasses: Record<MenuAlign, string> = {
  start: "left-0",
  end: "right-0",
};

const sideClasses: Record<MenuSide, string> = {
  bottom: "top-full mt-1",
  top: "bottom-full mb-1",
};

const menuItemSelector = '[role="menuitem"]:not(:disabled), [role="menuitemcheckbox"]:not(:disabled)';

/** An anchored action menu with roving arrow-key navigation: holds a `DropdownMenuTrigger` and a `DropdownMenuContent`. */
export function DropdownMenu({ open, defaultOpen = false, onOpenChange, children }: DropdownMenuProps) {
  const menuId = useId();
  const triggerId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement>(null);
  const focusTargetRef = useRef<OpenFocus>("none");
  const closingRef = useRef(false);
  const [uncontrolled, setUncontrolled] = useState(defaultOpen);
  const isOpen = open ?? uncontrolled;

  const setOpen = useCallback(
    (next: boolean, focus: OpenFocus = "none") => {
      closingRef.current = !next;
      focusTargetRef.current = next ? focus : "none";
      if (open === undefined) setUncontrolled(next);
      onOpenChange?.(next);
    },
    [open, onOpenChange],
  );

  return (
    <DropdownMenuContext value={{ open: isOpen, setOpen, focusTargetRef, menuId, triggerId, containerRef, triggerRef }}>
      <div
        ref={containerRef}
        className="relative inline-flex"
        onFocus={() => {
          closingRef.current = false;
        }}
        onBlur={(event) => {
          if (isOpen && !closingRef.current && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
      >
        {children}
      </div>
    </DropdownMenuContext>
  );
}

/** Opens the `DropdownMenuContent`; pass `asChild` to use a `Button`. */
export function DropdownMenuTrigger({ asChild = false, onClick, onKeyDown, ...props }: DropdownMenuTriggerProps) {
  const { open, setOpen, menuId, triggerId, triggerRef } = useDropdownMenuContext();
  const Comp = asChild ? Slot : "button";

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (open && event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
      if (!open) {
        event.preventDefault();
        setOpen(true, "first");
      }
    } else if (event.key === "ArrowUp") {
      if (!open) {
        event.preventDefault();
        setOpen(true, "last");
      }
    }
  };

  return (
    <Comp
      ref={(node: HTMLElement | null) => {
        triggerRef.current = node;
      }}
      id={triggerId}
      {...(asChild ? {} : { type: "button" as const })}
      aria-haspopup="menu"
      aria-expanded={open}
      aria-controls={open ? menuId : undefined}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) setOpen(!open, !open ? "first" : "none");
      }}
      onKeyDown={handleKeyDown}
      {...props}
    />
  );
}

/** The floating menu surface; supports ArrowUp/ArrowDown/Home/End navigation and Escape dismissal. */
export function DropdownMenuContent({
  align = "end",
  side = "bottom",
  onKeyDown,
  className,
  children,
  ...props
}: DropdownMenuContentProps) {
  const { open, setOpen, focusTargetRef, menuId, triggerId, containerRef, triggerRef } = useDropdownMenuContext();

  const bindMenu = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      const focusMode = focusTargetRef.current;
      if (focusMode !== "none") {
        focusTargetRef.current = "none";
        const items = [...node.querySelectorAll<HTMLButtonElement>(menuItemSelector)];
        const target = focusMode === "last" ? items[items.length - 1] : items[0];
        target?.focus();
      }
      const onPointerDown = (event: PointerEvent) => {
        if (event.target instanceof Node && !containerRef.current?.contains(event.target)) {
          setOpen(false);
        }
      };
      document.addEventListener("pointerdown", onPointerDown);
      return () => {
        document.removeEventListener("pointerdown", onPointerDown);
      };
    },
    [containerRef, focusTargetRef, setOpen],
  );

  if (!open) return null;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    const trigger = triggerRef.current;
    if (event.key === "Escape" || (event.key === "Tab" && event.shiftKey && trigger && trigger.tabIndex >= 0 && !trigger.matches(":disabled"))) {
      event.preventDefault();
      setOpen(false);
      trigger?.focus();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(menuItemSelector)];
    if (items.length === 0) return;
    const active = document.activeElement instanceof HTMLButtonElement ? items.indexOf(document.activeElement) : -1;
    let nextIndex = active;
    if (event.key === "ArrowDown") nextIndex = active < 0 ? 0 : (active + 1) % items.length;
    else if (event.key === "ArrowUp") nextIndex = active < 0 ? items.length - 1 : (active - 1 + items.length) % items.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = items.length - 1;
    event.preventDefault();
    items[nextIndex]?.focus();
  };

  return (
    <div
      ref={bindMenu}
      role="menu"
      tabIndex={-1}
      id={menuId}
      aria-labelledby={triggerId}
      onKeyDown={handleKeyDown}
      className={cn(
        "absolute z-50 flex max-h-[60dvh] min-w-48 flex-col overflow-y-auto overscroll-contain rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none",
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

/** A single clickable command inside `DropdownMenuContent`. */
export function DropdownMenuItem({
  variant = "default",
  disabled = false,
  onSelect,
  onClick,
  className,
  ...props
}: DropdownMenuItemProps) {
  const { setOpen, triggerRef } = useDropdownMenuContext();

  const handleClick: ComponentProps<"button">["onClick"] = (event) => {
    onClick?.(event);
    if (event.defaultPrevented || disabled) return;
    let prevented = false;
    onSelect?.({
      preventDefault: () => {
        prevented = true;
      },
    });
    if (!prevented) {
      setOpen(false);
      triggerRef.current?.focus();
    }
  };

  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      disabled={disabled}
      onClick={handleClick}
      className={cn(
        focusRing,
        "flex w-full cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-sm transition-colors duration-fast hover:bg-muted focus-visible:bg-muted disabled:pointer-events-none disabled:opacity-50",
        variant === "destructive" ? "text-destructive" : "text-popover-foreground",
        className,
      )}
      {...props}
    />
  );
}

/** A selectable option with a check mark inside `DropdownMenuContent`. */
export function DropdownMenuCheckboxItem({
  checked = false,
  disabled = false,
  onCheckedChange,
  onClick,
  className,
  children,
  ...props
}: DropdownMenuCheckboxItemProps) {
  const { setOpen, triggerRef } = useDropdownMenuContext();

  const handleClick: ComponentProps<"button">["onClick"] = (event) => {
    onClick?.(event);
    if (event.defaultPrevented || disabled) return;
    onCheckedChange?.(!checked);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <button
      type="button"
      role="menuitemcheckbox"
      tabIndex={-1}
      aria-checked={checked}
      disabled={disabled}
      onClick={handleClick}
      className={cn(
        focusRing,
        "flex w-full cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-sm text-popover-foreground transition-colors duration-fast hover:bg-muted focus-visible:bg-muted disabled:pointer-events-none disabled:opacity-50",
        checked && "bg-accent font-medium text-accent-foreground",
        className,
      )}
      {...props}
    >
      <span aria-hidden className="inline-flex size-4 shrink-0 items-center justify-center">
        {checked ? (
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-3.5">
            <path d="m3 8.5 3.5 3.5 6.5-8" />
          </svg>
        ) : null}
      </span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </button>
  );
}

/** A non-interactive section heading inside `DropdownMenuContent`. */
export function DropdownMenuLabel({ className, ...props }: DropdownMenuLabelProps) {
  return <div className={cn("px-2.5 py-1.5 text-xs font-medium text-muted-foreground", className)} {...props} />;
}

/** A horizontal divider between groups in `DropdownMenuContent`. */
export function DropdownMenuSeparator({ className, ...props }: DropdownMenuSeparatorProps) {
  return <div role="separator" className={cn("my-1 h-px bg-border", className)} {...props} />;
}
