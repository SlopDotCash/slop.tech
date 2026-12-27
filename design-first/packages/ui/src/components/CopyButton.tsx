import { type ComponentProps, useRef, useState } from "react";
import { writeClipboard } from "../lib/clipboard.ts";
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
  const [receipt, setReceipt] = useState<{ value: string; ok: boolean }>();
  const attemptRef = useRef(0);
  const copied = receipt?.value === value && receipt.ok;
  const failed = receipt?.value === value && !receipt.ok;

  const handleClick: ComponentProps<"button">["onClick"] = (event) => {
    onClick?.(event);
    if (event.defaultPrevented || disabled) return;
    const request = ++attemptRef.current;
    setReceipt(undefined);
    void writeClipboard(value).then((ok) => {
      if (attemptRef.current === request) setReceipt({ value, ok });
      if (ok) onCopy?.(value);
    });
  };

  const handleReset = () => {
    attemptRef.current++;
    setReceipt(undefined);
  };

  const resolvedSize = size ?? (showLabel ? "sm" : "icon");
  const currentLabel = copied ? copiedLabel : failed ? "Copy failed. Try again" : label;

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
          if (copied) handleReset();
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
      <span className={failed && !showLabel ? "text-xs text-destructive" : "sr-only"} role="status" aria-live="polite">
        {copied ? copiedLabel : failed ? "Copy failed. Try again" : ""}
      </span>
    </>
  );
}
