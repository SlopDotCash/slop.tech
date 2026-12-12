import type { ChangeEvent, ComponentProps } from "react";
import { cn, focusRing } from "../lib/cn.ts";

export type SelectProps = ComponentProps<"select"> & {
  /** Marks the selection as refused, visibly and through `aria-invalid`. */
  invalid?: boolean;
  /** Optional placeholder option shown when the value is empty. */
  placeholder?: string;
  /** Convenience handler invoked with the newly selected value. */
  onValueChange?: (value: string) => void;
};

export type SelectOptionProps = ComponentProps<"option">;
export type SelectGroupProps = ComponentProps<"optgroup">;

/** A single-choice dropdown menu backed by a native select control. Name it with a `Label` or `aria-label`. */
export function Select({
  invalid = false,
  placeholder,
  onValueChange,
  onChange,
  className,
  children,
  ...props
}: SelectProps) {
  const handleChange = (event: ChangeEvent<HTMLSelectElement>) => {
    onChange?.(event);
    onValueChange?.(event.currentTarget.value);
  };

  return (
    <span className="relative inline-flex w-full items-center">
      <select
        aria-invalid={invalid || undefined}
        onChange={handleChange}
        className={cn(
          focusRing,
          "h-9 w-full appearance-none rounded-md border border-input bg-background pr-8 pl-3 text-sm text-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive",
          className,
        )}
        {...props}
      >
        {placeholder !== undefined ? (
          <option value="" disabled={props.required}>
            {placeholder}
          </option>
        ) : null}
        {children}
      </select>
      <svg
        aria-hidden
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pointer-events-none absolute right-2.5 size-4 text-muted-foreground"
      >
        <path d="m4 6 4 4 4-4" />
      </svg>
    </span>
  );
}

/** One selectable option inside a `Select`. */
export function SelectOption(props: SelectOptionProps) {
  return <option {...props} />;
}

/** A labelled group of options inside a `Select`. */
export function SelectGroup(props: SelectGroupProps) {
  return <optgroup {...props} />;
}
