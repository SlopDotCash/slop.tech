import { type ComponentProps, useState } from "react";
import { cn, focusRing } from "../lib/cn.ts";

export type SwitchProps = Omit<ComponentProps<"button">, "children" | "onChange" | "type"> & {
  /** Controlled on-or-off state. */
  checked?: boolean;
  /** Initial state when uncontrolled. */
  defaultChecked?: boolean;
  /** Called with the next boolean state when toggled. */
  onCheckedChange?: (checked: boolean) => void;
  /** Marks the switch as invalid, visibly and through `aria-invalid`. */
  invalid?: boolean;
};

/** An immediate on-or-off toggle. Name it with a `Label` or `aria-label`. */
export function Switch({
  checked,
  defaultChecked = false,
  onCheckedChange,
  invalid = false,
  disabled = false,
  onClick,
  className,
  ...props
}: SwitchProps) {
  const [uncontrolled, setUncontrolled] = useState(defaultChecked);
  const isChecked = checked ?? uncontrolled;

  const handleClick: ComponentProps<"button">["onClick"] = (event) => {
    onClick?.(event);
    if (event.defaultPrevented || disabled) return;
    const next = !isChecked;
    if (checked === undefined) setUncontrolled(next);
    onCheckedChange?.(next);
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isChecked}
      aria-invalid={invalid || undefined}
      data-state={isChecked ? "checked" : "unchecked"}
      disabled={disabled}
      onClick={handleClick}
      className={cn(
        focusRing,
        "peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent p-0.5 transition-colors duration-base ease-standard disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive",
        isChecked ? "bg-ok" : "bg-input",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        data-state={isChecked ? "checked" : "unchecked"}
        className={cn(
          "pointer-events-none block size-4 rounded-full bg-card shadow-sm transition-transform duration-base ease-standard",
          isChecked ? "translate-x-4" : "translate-x-0",
        )}
      />
    </button>
  );
}
