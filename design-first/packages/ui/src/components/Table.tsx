import type { ComponentProps } from "react";
import { cn, focusRing } from "../lib/cn.ts";

export type TableProps = ComponentProps<"table">;
export type TableHeaderProps = ComponentProps<"thead">;
export type TableBodyProps = ComponentProps<"tbody">;
export type TableFooterProps = ComponentProps<"tfoot">;
export type TableRowProps = ComponentProps<"tr"> & {
  /** Highlights the row as currently selected. */
  selected?: boolean;
};
export type TableHeadProps = ComponentProps<"th">;
export type TableCellProps = ComponentProps<"td">;
export type TableCaptionProps = ComponentProps<"caption">;

/** A structured data table wrapped in a horizontal scroll container for narrow viewports. */
export function Table({ className, ...props }: TableProps) {
  return (
    <div tabIndex={0} className={cn(focusRing, "w-full overflow-x-auto rounded-md")}>
      <table className={cn("w-full caption-bottom border-collapse text-sm", className)} {...props} />
    </div>
  );
}

/** The header section of a `Table`. */
export function TableHeader({ className, ...props }: TableHeaderProps) {
  return <thead className={cn("border-b border-border", className)} {...props} />;
}

/** The main body rows of a `Table`. */
export function TableBody({ className, ...props }: TableBodyProps) {
  return <tbody className={cn("divide-y divide-border", className)} {...props} />;
}

/** Summary or total rows at the foot of a `Table`. */
export function TableFooter({ className, ...props }: TableFooterProps) {
  return <tfoot className={cn("border-t border-input font-semibold text-foreground", className)} {...props} />;
}

/** A single row inside a `TableHeader`, `TableBody`, or `TableFooter`. */
export function TableRow({ selected = false, className, ...props }: TableRowProps) {
  return (
    <tr
      data-state={selected ? "selected" : undefined}
      aria-selected={selected || undefined}
      className={cn(
        "transition-colors duration-fast hover:bg-muted/60 data-[state=selected]:bg-accent",
        className,
      )}
      {...props}
    />
  );
}

/** A column header cell inside `TableHeader`. */
export function TableHead({ scope = "col", className, ...props }: TableHeadProps) {
  return (
    <th
      scope={scope}
      className={cn("px-4 py-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground", className)}
      {...props}
    />
  );
}

/** A data cell inside `TableRow`. */
export function TableCell({ className, ...props }: TableCellProps) {
  return <td className={cn("px-4 py-2.5 align-middle text-foreground", className)} {...props} />;
}

/** An accessible title describing the contents of a `Table`. */
export function TableCaption({ className, ...props }: TableCaptionProps) {
  return <caption className={cn("mt-2 text-left text-xs text-muted-foreground", className)} {...props} />;
}
