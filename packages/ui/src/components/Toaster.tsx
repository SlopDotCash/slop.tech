import { type ComponentProps, type ReactNode, use, useRef, useState } from "react";
import { cn } from "../lib/cn.ts";
import { ToastContext, type ToastInput, type ToastItem } from "../lib/toast.ts";
import { Toast } from "./Toast.tsx";

type ToasterPosition = "bottom-center" | "bottom-right" | "top-right";

export type ToastProviderProps = {
  /** Initial toast notifications, useful for server-rendered or story states. */
  initialToasts?: readonly ToastItem[];
  /** Where the person is now: a toast raised with `local` shows only while the scope stays the one it was raised in. */
  scope?: string;
  /** How many of the newest toasts are kept; older ones go. */
  limit?: number;
  /** Application subtree able to call `useToast()`. */
  children?: ReactNode;
};

export type ToasterProps = ComponentProps<"div"> & {
  /** Explicit list of notifications to display; falls back to `ToastProvider` context when omitted. */
  toasts?: readonly ToastItem[];
  /** Called when a user dismisses a toast from the explicit `toasts` list. */
  onDismiss?: (id: string) => void;
  /** Viewport edge where notifications stack. */
  position?: ToasterPosition;
  /** Accessible landmark label for the notifications region. */
  label?: string;
};

const positionClasses: Record<ToasterPosition, string> = {
  "bottom-center": "bottom-4 left-1/2 -translate-x-1/2 items-center",
  "bottom-right": "right-4 bottom-4 items-end",
  "top-right": "top-4 right-4 items-end",
};

/** Supplies `useToast()` state to its subtree without timers or effects. */
export function ToastProvider({ initialToasts = [], scope = "", limit = 3, children }: ToastProviderProps) {
  const counterRef = useRef(0);
  const [kept, setToasts] = useState<readonly ToastItem[]>(initialToasts);
  const current = (item: ToastItem) => item.scope === undefined || item.scope === scope;
  const toasts = kept.filter(current);

  const toast = ({ local = false, ...input }: ToastInput): string => {
    counterRef.current += 1;
    const id = input.id ?? `toast-${counterRef.current}`;
    const entry: ToastItem = local ? { ...input, id, scope } : { ...input, id };
    setToasts((prev) => [...prev.filter((item) => item.id !== id && current(item)), entry].slice(-limit));
    return id;
  };

  const dismiss = (id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  };

  const clear = () => {
    setToasts([]);
  };

  return <ToastContext value={{ toasts, toast, dismiss, clear }}>{children}</ToastContext>;
}

/** Fixed live-region container that stacks active `Toast` notifications. */
export function Toaster({
  toasts,
  onDismiss,
  position = "bottom-center",
  label = "Notifications",
  className,
  children,
  ...props
}: ToasterProps) {
  const ctx = use(ToastContext);
  const items = toasts ?? ctx?.toasts ?? [];
  const handleDismiss =
    toasts !== undefined
      ? onDismiss
      : ctx
        ? (id: string) => {
            ctx.dismiss(id);
            onDismiss?.(id);
          }
        : onDismiss;

  return (
    <div
      role="region"
      aria-label={label}
      className={cn(
        "pointer-events-none fixed z-50 flex w-full max-w-sm flex-col gap-2 px-4",
        positionClasses[position],
        className,
      )}
      {...props}
    >
      {items.map((item) => (
        <Toast
          key={item.id}
          variant={item.variant}
          title={item.title}
          description={item.description}
          action={item.action}
          onDismiss={handleDismiss ? () => handleDismiss(item.id) : undefined}
        />
      ))}
      {children}
    </div>
  );
}
