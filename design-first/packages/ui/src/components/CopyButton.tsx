import { type ComponentProps, useState } from "react";
import { cn } from "../lib/cn.ts";
import { Button, type ButtonProps } from "./Button.tsx";

export type CopyButtonProps = Omit<ButtonProps, "asChild" | "children" | "onCopy"> & {
  /** Text written to the clipboard when activated. */
  value: string;
  /** Accessible name before copying, and visible label when `showLabel` is set. */
  label?: string;
  /** Accessible feedback after copying, and visible label when `showLabel` is set. */
  copiedLabel?: string;
  /** Renders the text label beside the icon instead of an icon-only button. */
  showLabel?: boolean;
  /** Called after copying the value. */
  onCopy?: (value: string) => void;
};

/** Copies text to the clipboard and announces the copied state visually and via a polite live region. */
export function CopyButton({
  value,
  label = "Copy",
  copiedLabel = "Copied",
  showLabel = false,
  variant = "ghost",
  size,
  onCopy,
  onClick,
  onBlur,
  onMouseLeave,
  disabled = false,
  className,
  ...props
}: CopyButtonProps) {
  const [copiedFor, setCopiedFor] = useState<string | null>(null);
  const copied = copiedFor === value;

  const handleClick: ComponentProps<"button">["onClick"] = (event) => {
    onClick?.(event);
    if (event.defaultPrevented || disabled) return;
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value).catch(() => undefined);
    }
    setCopiedFor(value);
    onCopy?.(value);
  };

  const handleReset = () => {
    if (copiedFor !== null) setCopiedFor(null);
  };

  const resolvedSize = size ?? (showLabel ? "sm" : "icon");
  const currentLabel = copied ? copiedLabel : label;

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={resolvedSize}
        disabled={disabled}
        aria-label={showLabel ? undefined : currentLabel}
        data-copied={copied ? "true" : "false"}
        onClick={handleClick}
        onBlur={(event) => {
          onBlur?.(event);
          handleReset();
        }}
        onMouseLeave={(event) => {
          onMouseLeave?.(event);
          handleReset();
        }}
        className={cn(copied && "text-ok", className)}
        {...props}
      >
        {copied ? (
          <svg
            aria-hidden
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-4"
          >
            <path d="m3 8.5 3.5 3.5 6.5-8" />
          </svg>
        ) : (
          <svg
            aria-hidden
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-4"
          >
            <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
            <path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5" />
          </svg>
        )}
        {showLabel ? <span>{currentLabel}</span> : null}
      </Button>
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? copiedLabel : ""}
      </span>
    </>
  );
}
