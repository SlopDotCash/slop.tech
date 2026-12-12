// spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client"
import { Badge, Button, Card, Input } from "@repo/ui"
import { useState } from "react"
import { PreviewFrame } from "../PreviewFrame.tsx"
import { type CommentRow, commentVariant, type VersionRow } from "./frames.ts"

interface CommentSelection {
  readonly comments: ReadonlyArray<CommentRow>
  readonly selected: number | undefined
  readonly onSelect: (n: number) => void
}

interface ViewerProps extends CommentSelection {
  readonly version: Pick<VersionRow, "n" | "url">
  readonly onPin?: (point: { x: number; y: number }) => void
}

const pinPosition = (percent: number) => `clamp(4 * var(--spacing), ${percent}%, 100% - 4 * var(--spacing))`

export function PrototypeViewer({ version, comments, selected, onSelect, onPin }: ViewerProps) {
  return (
    <div className="relative isolate aspect-video w-full shrink-0 self-start overflow-hidden rounded-lg border border-border bg-muted">
      <PreviewFrame title={`Prototype version ${version.n}`} url={version.url} className="absolute inset-0 size-full border-0 bg-background" />
      {onPin ? (
        <button
          type="button"
          className="absolute inset-0 z-30 cursor-crosshair"
          aria-label="Place a comment pin on the preview"
          onClick={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            const percent = (n: number, d: number) => d > 0 ? Math.max(0, Math.min(100, Math.round(n * 100 / d))) : 50
            onPin(event.detail ? { x: percent(event.clientX - bounds.left, bounds.width), y: percent(event.clientY - bounds.top, bounds.height) } : { x: 50, y: 50 })
          }}
        />
      ) : null}
      {comments.map((c) => (
        <button
          key={c.n}
          type="button"
          aria-label={`Comment ${c.n}`}
          aria-pressed={selected === c.n}
          disabled={!!onPin}
          onClick={() => onSelect(c.n)}
          style={{ left: pinPosition(c.x), top: pinPosition(c.y) }}
          className="absolute flex size-6 -translate-1/2 cursor-pointer items-center justify-center rounded-full bg-info font-mono text-xs font-semibold text-primary-foreground shadow-md focus-visible:z-20 aria-pressed:z-10 aria-pressed:ring-2 aria-pressed:ring-ring"
        >
          {c.n}
        </button>
      ))}
    </div>
  )
}

interface ThreadProps extends CommentSelection {
  readonly busy: boolean
  readonly onReply?: (n: number, text: string) => Promise<boolean>
  readonly onSend?: (n: number) => void
  readonly onResolve?: (n: number) => void
}

export function CommentThreads({ comments, selected, onSelect, busy, onReply, onSend, onResolve }: ThreadProps) {
  const [drafts, setDrafts] = useState<Readonly<Record<number, string>>>({})
  const comment = comments.find((c) => c.n === selected)
  const reply = comment ? drafts[comment.n] ?? "" : ""
  if (!comments.length) return <p className="text-sm text-muted-foreground">No comments on this version.</p>
  return (
    <>
      <div role="group" aria-label="Comment threads" className="flex max-h-48 flex-col gap-1 overflow-y-auto p-1">
        {comments.map((c) => (
          <button
            key={c.n}
            type="button"
            aria-pressed={selected === c.n}
            onClick={() => onSelect(c.n)}
            className="flex min-h-11 shrink-0 cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted aria-pressed:bg-accent aria-pressed:text-accent-foreground"
          >
            <span className="min-w-0 flex-1 truncate">{c.n}. {c.text}</span>
            <Badge variant={commentVariant[c.state]}>{c.state}</Badge>
          </button>
        ))}
      </div>
      {comment ? (
        <Card className="min-w-0 gap-3 p-4 wrap-anywhere" aria-label={`Comment ${comment.n}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-info font-mono text-xs text-primary-foreground">{comment.n}</span>
              {comment.by}
            </span>
            <Badge variant={commentVariant[comment.state]} dot>{comment.state}</Badge>
          </div>
          <p className="text-sm">{comment.text}</p>
          {comment.replies.map((r, position) => (
            <p key={`${comment.n}/${position}`} className="border-l-2 border-border pl-3 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{r.by}</span> {r.text}
            </p>
          ))}
          {comment.state !== "resolved" && onReply ? (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (busy || !reply.trim()) return
                const { n } = comment
                void onReply(n, reply.trim()).then((sent) => {
                  if (sent) setDrafts((old) => old[n] === reply ? { ...old, [n]: "" } : old)
                })
              }}
            >
              <Input className="min-w-0 flex-1" aria-label={`Reply to comment ${comment.n}`} placeholder="Reply" value={reply} onChange={(e) => {
                const text = e.target.value
                setDrafts((old) => ({ ...old, [comment.n]: text }))
              }} />
              <Button type="submit" size="sm" variant="outline" disabled={busy || !reply.trim()}>Reply</Button>
            </form>
          ) : null}
          {comment.state === "open" && onSend && onResolve ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy} onClick={() => onSend(comment.n)}>Send to agent</Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => onResolve(comment.n)}>No change needed</Button>
            </div>
          ) : null}
        </Card>
      ) : null}
    </>
  )
}
