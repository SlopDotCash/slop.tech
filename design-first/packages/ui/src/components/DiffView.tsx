import type { ComponentProps } from "react";
import { cn, focusRing } from "../lib/cn.ts";

export type DiffLineType = "context" | "add" | "del" | "hunk";

export type DiffLine = {
  /** Whether the line is unchanged context, added, removed, or a hunk header. */
  type: DiffLineType;
  /** The line contents without the leading `+` / `-` diff marker. */
  content: string;
  /** Original file line number, when applicable. */
  oldNumber?: number;
  /** Updated file line number, when applicable. */
  newNumber?: number;
};

export type DiffViewProps = Omit<ComponentProps<"div">, "children"> & {
  /** Structured diff lines to render. Takes precedence over `diff`. */
  lines?: readonly DiffLine[];
  /** Unified diff string parsed automatically into structured lines when `lines` is omitted. */
  diff?: string;
  /** Optional filename shown in the header bar alongside added and removed counts. */
  filename?: string;
  /** Shows old and new line number gutters. */
  showLineNumbers?: boolean;
};

const parseUnifiedDiff = (raw: string): readonly DiffLine[] => {
  if (!raw) return [];
  const result: DiffLine[] = [];
  let oldNum = 1;
  let newNum = 1;

  for (const line of raw.split("\n")) {
    if (line.startsWith("@@")) {
      const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      if (match) {
        oldNum = Number(match[1]);
        newNum = Number(match[2]);
      }
      result.push({ type: "hunk", content: line });
    } else if (line.startsWith("+") && !line.startsWith("+++")) {
      result.push({ type: "add", content: line.slice(1), newNumber: newNum });
      newNum += 1;
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      result.push({ type: "del", content: line.slice(1), oldNumber: oldNum });
      oldNum += 1;
    } else if (line.startsWith(" ")) {
      result.push({ type: "context", content: line.slice(1), oldNumber: oldNum, newNumber: newNum });
      oldNum += 1;
      newNum += 1;
    } else {
      result.push({ type: "context", content: line, oldNumber: oldNum, newNumber: newNum });
      oldNum += 1;
      newNum += 1;
    }
  }
  return result;
};

const rowStyles: Record<DiffLineType, string> = {
  context: "border-l-2 border-transparent text-foreground",
  add: "border-l-2 border-ok bg-ok/15 text-foreground",
  del: "border-l-2 border-destructive bg-destructive/15 text-foreground",
  hunk: "border-l-2 border-info bg-accent/60 text-muted-foreground",
};

const prefixOf: Record<DiffLineType, string> = {
  context: " ",
  add: "+",
  del: "-",
  hunk: "",
};

/** Renders a unified code diff in IBM Plex Mono with old/new line numbers, added/removed styling, and horizontal scroll. */
export function DiffView({
  lines,
  diff = "",
  filename,
  showLineNumbers = true,
  className,
  ...props
}: DiffViewProps) {
  const entries = lines ?? parseUnifiedDiff(diff);
  const seen = new Map<string, number>();
  const keyedEntries = entries.map((entry) => {
    const base = `${entry.type}:${entry.oldNumber ?? ""}:${entry.newNumber ?? ""}:${entry.content}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return { entry, key: count === 0 ? base : `${base}#${count}` };
  });
  const added = entries.filter((entry) => entry.type === "add").length;
  const removed = entries.filter((entry) => entry.type === "del").length;

  return (
    <div
      className={cn("overflow-hidden rounded-lg border border-border bg-muted text-foreground", className)}
      {...props}
    >
      {filename ? (
        <div className="flex items-center justify-between gap-3 border-b border-border bg-card px-3 py-1.5 text-xs">
          <span className="truncate font-mono font-medium text-foreground">{filename}</span>
          <span className="flex shrink-0 items-center gap-2 font-mono tabular-nums">
            <span className="text-ok" aria-label={`${added} added`}>+{added}</span>
            <span className="text-destructive" aria-label={`${removed} removed`}>-{removed}</span>
          </span>
        </div>
      ) : null}
      <div tabIndex={0} className={cn(focusRing, "overflow-x-auto")}>
        <div className="min-w-max py-1 font-mono text-xs leading-relaxed">
          {keyedEntries.map(({ entry, key }) => (
            <div
              key={key}
              data-diff-type={entry.type}
              className={cn("flex px-3 whitespace-pre", rowStyles[entry.type])}
            >
              {showLineNumbers ? (
                <>
                  <span
                    aria-hidden
                    className="w-9 shrink-0 pr-2 text-right text-muted-foreground tabular-nums select-none"
                  >
                    {entry.oldNumber ?? ""}
                  </span>
                  <span
                    aria-hidden
                    className="w-9 shrink-0 pr-3 text-right text-muted-foreground tabular-nums select-none"
                  >
                    {entry.newNumber ?? ""}
                  </span>
                </>
              ) : null}
              <span aria-hidden className="w-4 shrink-0 text-muted-foreground select-none">
                {prefixOf[entry.type]}
              </span>
              <span className="flex-1">{entry.content || " "}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
