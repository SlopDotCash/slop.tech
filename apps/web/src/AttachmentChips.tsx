// spec/chat/index.md, "Story: Attach files to a prompt or message"
import { Button, cn, Input } from "@repo/ui"
import { useRef } from "react"
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  attachmentKindLabel,
  attachmentKindName,
  attachmentPreviewSrc,
  formatAttachmentBytes,
  type PromptAttachment,
} from "./attachments.ts"
import { Icon } from "./Icon.tsx"

interface AttachmentPickerProps {
  readonly disabled: boolean
  readonly onAddFiles: (files: ReadonlyArray<File>) => void
  readonly size?: "sm" | "md"
  readonly className?: string
}

export function AttachmentPicker({ disabled, onAddFiles, size = "sm", className }: AttachmentPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <>
      <Input
        ref={inputRef}
        type="file"
        hidden
        multiple
        accept={ALLOWED_ATTACHMENT_ACCEPT}
        aria-label="Add files"
        disabled={disabled}
        onChange={(event) => {
          const selected = [...(event.currentTarget.files ?? [])]
          event.currentTarget.value = ""
          if (selected.length) onAddFiles(selected)
        }}
      />
      <Button
        type="button"
        variant="ghost"
        size={size}
        disabled={disabled}
        data-story='spec/chat/index.md, "Story: Attach files to a prompt or message"'
        data-quint="attachFile"
        title="Attach images, PDFs and other files"
        onClick={() => inputRef.current?.click()}
        className={cn(size === "sm" && "h-8 gap-1.5 px-2 text-xs font-medium text-muted-foreground hover:text-foreground", className)}
      >
        <Icon name="paperclip" className={size === "sm" ? "size-3.5" : undefined} />
        Add files
      </Button>
    </>
  )
}

interface AttachmentChipsProps {
  readonly attachments: ReadonlyArray<PromptAttachment>
  readonly disabled?: boolean
  readonly onRemove?: (id: string) => void
  readonly variant?: "composer" | "sent"
  readonly className?: string
}

export function AttachmentChips({ attachments, disabled, onRemove, variant = "composer", className }: AttachmentChipsProps) {
  if (attachments.length === 0) return null
  const isSent = variant === "sent"
  return (
    <ul
      aria-label="Attached files"
      className={cn("flex flex-wrap items-center gap-2", className)}
    >
      {attachments.map((att) => {
        const preview = attachmentPreviewSrc(att)
        if (isSent && preview) {
          return (
            <li
              key={att.id}
              className="flex max-w-full items-center gap-2.5 overflow-hidden rounded-lg border border-border bg-card p-1.5 pr-2.5 text-foreground shadow-sm"
            >
              <img
                src={preview}
                alt={att.name}
                className="size-12 shrink-0 rounded-md border border-border/60 object-cover"
              />
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="max-w-44 truncate text-xs font-medium text-foreground">{att.name}</span>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {attachmentKindName(att.kind)} · {formatAttachmentBytes(att.bytes)}
                </span>
              </div>
            </li>
          )
        }
        return (
          <li
            key={att.id}
            className={cn(
              "inline-flex max-w-full items-center gap-2 rounded-lg border border-border px-2 py-1 text-xs",
              isSent ? "bg-card text-foreground shadow-sm" : "bg-muted/60 text-foreground",
            )}
          >
            {preview ? (
              <img
                src={preview}
                alt={att.name}
                className="size-6 shrink-0 rounded border border-border/60 object-cover"
              />
            ) : (
              <span
                aria-label={attachmentKindName(att.kind)}
                className="inline-flex shrink-0 items-center rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-muted-foreground uppercase"
              >
                {attachmentKindLabel(att.kind)}
              </span>
            )}
            <span className="max-w-40 truncate font-medium text-foreground">{att.name}</span>
            <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
              {formatAttachmentBytes(att.bytes)}
            </span>
            {onRemove ? (
              <button
                type="button"
                disabled={disabled}
                aria-label={`Remove ${att.name}`}
                onClick={() => onRemove(att.id)}
                className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground transition-colors disabled:pointer-events-none disabled:opacity-50 hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <Icon name="x" className="size-3" />
              </button>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
