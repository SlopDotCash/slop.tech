import { type ChangeEvent, type ComponentProps, type DragEvent, useId, useRef, useState } from "react";
import { cn, focusRing } from "../lib/cn.ts";

export type FileUploadProps = Omit<ComponentProps<"div">, "children" | "onChange"> & {
  /** Comma-separated file extensions or MIME types accepted by the input, such as `.p8,.p12`. */
  accept?: string;
  /** Allows picking or dropping more than one file at once. */
  multiple?: boolean;
  /** Disables selecting or dropping files. */
  disabled?: boolean;
  /** Marks the control as invalid, visibly and through `aria-invalid`. */
  invalid?: boolean;
  /** Prompt shown inside the dropzone and used as the file input's accessible label. */
  label?: string;
  /** Optional short constraint hint shown below the label. */
  hint?: string;
  /** Controlled list of currently selected files. */
  files?: readonly File[];
  /** Called whenever files are added or removed. */
  onFilesChange?: (files: readonly File[]) => void;
  /** Optional maximum file size in bytes; oversized files are rejected with an alert. */
  maxSizeBytes?: number;
  /** Input `name` attribute for form submission. */
  name?: string;
  /** Optional explicit `id` for the underlying file input. */
  inputId?: string;
};

const formatSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const matchesType = (file: File, type: string): boolean => {
  if (type.startsWith(".")) return file.name.toLowerCase().endsWith(type);
  if (type === "*/*") return true;
  const mime = file.type.toLowerCase();
  return type.endsWith("/*") ? mime.startsWith(type.slice(0, -1)) : mime === type;
};

/** A drag-and-drop zone paired with an accessible file input for signing keys, certificates, and assets. */
export function FileUpload({
  accept,
  multiple = false,
  disabled = false,
  invalid = false,
  label = "Choose a file or drop it here",
  hint,
  files,
  onFilesChange,
  maxSizeBytes,
  name,
  inputId,
  className,
  ...props
}: FileUploadProps) {
  const generatedId = useId();
  const id = inputId ?? generatedId;
  const inputRef = useRef<HTMLInputElement>(null);
  const [uncontrolled, setUncontrolled] = useState<readonly File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = files ?? uncontrolled;
  const seenFiles = new Map<string, number>();
  const keyedFiles = selected.map((file, position) => {
    const base = `${file.name}:${file.size}:${file.lastModified}`;
    const count = seenFiles.get(base) ?? 0;
    seenFiles.set(base, count + 1);
    return { file, position, key: count === 0 ? base : `${base}#${count}` };
  });

  const commitFiles = (incoming: readonly File[]) => {
    if (disabled) return;
    if (!multiple && incoming.length > 1) {
      setError("Choose one file at a time.");
      return;
    }
    const types = accept?.toLowerCase().split(",").map((type) => type.trim()).filter(Boolean);
    if (types?.length) {
      const unsupported = incoming.find((file) => !types.some((type) => matchesType(file, type)));
      if (unsupported) {
        setError(`${unsupported.name} is not supported. Choose a file matching ${types.join(", ")}.`);
        return;
      }
    }
    if (maxSizeBytes !== undefined) {
      const tooLarge = incoming.find((file) => file.size > maxSizeBytes);
      if (tooLarge) {
        setError(`${tooLarge.name} exceeds the ${formatSize(maxSizeBytes)} limit.`);
        return;
      }
    }
    setError(null);
    const next = multiple ? [...selected, ...incoming] : incoming;
    if (files === undefined) setUncontrolled(next);
    onFilesChange?.(next);
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const list = event.currentTarget.files;
    if (!list || list.length === 0) return;
    commitFiles([...list]);
    event.currentTarget.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    const dropped = [...event.dataTransfer.files];
    if (dropped.length > 0) commitFiles(dropped);
  };

  const removeAt = (index: number) => {
    if (disabled) return;
    setError(null);
    const next = selected.filter((_, itemIndex) => itemIndex !== index);
    if (files === undefined) setUncontrolled(next);
    onFilesChange?.(next);
    inputRef.current?.focus();
  };

  const hasError = invalid || error !== null;

  return (
    <div className={cn("flex flex-col gap-2", className)} {...props}>
      <div
        data-dragging={dragging ? "true" : "false"}
        onDragEnter={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "relative rounded-lg border border-dashed bg-card transition-colors duration-fast has-focus-visible:ring-2 has-focus-visible:ring-ring",
          dragging ? "border-ring bg-accent/50" : hasError ? "border-destructive" : "border-input hover:bg-muted/60",
          disabled && "cursor-not-allowed opacity-50",
        )}
      >
        <input
          ref={inputRef}
          id={id}
          name={name}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          aria-invalid={hasError || undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={handleChange}
          className="sr-only"
        />
        <label
          htmlFor={id}
          className={cn(
            "flex flex-col items-center justify-center gap-1.5 px-4 py-6 text-center",
            disabled ? "cursor-not-allowed" : "cursor-pointer",
          )}
        >
          <svg
            aria-hidden
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-5 text-muted-foreground"
          >
            <path d="M10 13V4m0 0L6.5 7.5M10 4l3.5 3.5" />
            <path d="M3.5 13.5v1.25A1.75 1.75 0 0 0 5.25 16.5h9.5a1.75 1.75 0 0 0 1.75-1.75V13.5" />
          </svg>
          <span className="text-sm font-medium text-foreground">{label}</span>
          {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
        </label>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="wrap-anywhere text-xs text-destructive">
          {error}
        </p>
      ) : null}
      {selected.length > 0 ? (
        <ul className="divide-y divide-border rounded-md border border-border bg-card">
          {keyedFiles.map(({ file, position, key }) => (
            <li key={key} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">{file.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatSize(file.size)}</span>
              <button
                type="button"
                disabled={disabled}
                aria-label={`Remove ${file.name}`}
                onClick={() => removeAt(position)}
                className={cn(
                  focusRing,
                  "inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50",
                )}
              >
                <svg aria-hidden viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="size-3.5">
                  <path d="m3 3 10 10M13 3 3 13" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
