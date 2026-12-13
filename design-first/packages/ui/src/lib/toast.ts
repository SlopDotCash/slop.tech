import { createContext, type ReactNode, use } from "react";

export type ToastVariant = "default" | "info" | "success" | "warning" | "danger";

export type ToastItem = {
  id: string;
  title: ReactNode;
  description?: ReactNode;
  variant?: ToastVariant;
  action?: ReactNode;
  scope?: string;
};

export type ToastInput = Omit<ToastItem, "id" | "scope"> & { id?: string; local?: boolean };

export type ToastContextValue = {
  toasts: readonly ToastItem[];
  toast: (item: ToastInput) => string;
  dismiss: (id: string) => void;
  clear: () => void;
};

export const ToastContext = createContext<ToastContextValue | null>(null);

export const useToast = (): ToastContextValue => {
  const ctx = use(ToastContext);
  if (!ctx) throw new Error("useToast must be called inside <ToastProvider>.");
  return ctx;
};
