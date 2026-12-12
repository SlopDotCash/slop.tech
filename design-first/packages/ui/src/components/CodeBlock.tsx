import type { ComponentProps } from "react";
import { cn, focusRing } from "../lib/cn.ts";
import { CopyButton } from "./CopyButton.tsx";

export type CodeBlockProps = Omit<ComponentProps<"div">, "children"> & {
  /** Source text or command displayed in monospace. */
  code: string;
  /** Optional filename or path shown in the header bar. */
  filename?: string;
  /** Optional language label shown in the header bar. */
  language?: string;
  /** Shows right-aligned line numbers alongside each line. */
  showLineNumbers?: boolean;
  /** First line number when `showLineNumbers` is enabled. */
  startLine?: number;
  /** Renders a clipboard copy button. */
  copyable?: boolean;
  /** Wraps long lines instead of scrolling horizontally. */
  wrap?: boolean;
};

/** A monospace code block using IBM Plex Mono with optional line numbers, horizontal scroll, and copy action. */
export function CodeBlock({
  code,
  filename,
  language,
  showLineNumbers = false,
  startLine = 1,
  copyable = true,
  wrap = false,
  className,
  ...props
}: CodeBlockProps) {
  const lines = code.length > 0 ? code.split("\n") : [""];
  const hasHeader = Boolean(filename || language);

  return (
    <div
      className={cn("relative overflow-hidden rounded-lg border border-border bg-muted text-foreground", className)}
      {...props}
    >
      {hasHeader ? (
        <div className="flex items-center justify-between gap-3 border-b border-border bg-card px-3 py-1.5">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            {filename ? <span className="truncate font-mono font-medium text-foreground">{filename}</span> : null}
            {language ? <span className="text-muted-foreground">{language}</span> : null}
          </div>
          {copyable ? <CopyButton value={code} size="icon" className="size-7" label="Copy code" /> : null}
        </div>
      ) : copyable ? (
        <div className="absolute top-1.5 right-1.5 z-10">
          <CopyButton value={code} size="icon" className="size-7 bg-muted/90" label="Copy code" />
        </div>
      ) : null}
      <pre
        tabIndex={0}
        className={cn(
          focusRing,
          "m-0 overflow-x-auto p-3 font-mono text-xs leading-relaxed text-foreground",
          !hasHeader && copyable && "pr-10",
          wrap ? "break-words whitespace-pre-wrap" : "whitespace-pre",
        )}
      >
        <code className="block min-w-full font-mono">
          {showLineNumbers
            ? lines.map((line, index) => (
                <span key={`${startLine + index}-${line.length}`} className="flex">
                  <span
                    aria-hidden
                    className="mr-4 inline-block w-8 shrink-0 text-right text-muted-foreground tabular-nums select-none"
                  >
                    {startLine + index}
                  </span>
                  <span className="min-w-0 flex-1">{line || " "}</span>
                </span>
              ))
            : code}
        </code>
      </pre>
    </div>
  );
}
