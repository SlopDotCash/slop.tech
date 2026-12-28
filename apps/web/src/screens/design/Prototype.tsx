// spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client"
import { Badge, Button, Card, Input } from "@repo/ui"
import { Link } from "../../Link.tsx"
import { PreviewFrame } from "../PreviewFrame.tsx"
import { PreviewPicker } from "../PreviewPicker.tsx"
import { type CommentRow, commentVariant, type VersionRow } from "./frames.ts"

interface CommentSelection {
  readonly comments: ReadonlyArray<CommentRow>
  readonly selected: number | undefined
  readonly onSelect: (n: number) => void
}

interface ViewerProps extends CommentSelection {
  readonly version: Pick<VersionRow, "n" | "url">
  readonly draftPin?: { readonly x: number; readonly y: number }
  readonly onPin?: (point?: { x: number; y: number }) => void
}

const pinPosition = (percent: number) => `clamp(4 * var(--spacing), ${percent}%, 100% - 4 * var(--spacing))`

export function PrototypeViewer({ version, comments, selected, onSelect, onPin, draftPin }: ViewerProps) {
  return (
    <div className="relative isolate aspect-video w-full shrink-0 self-start overflow-hidden rounded-lg border border-border bg-muted">
      <PreviewFrame title={`Prototype version ${version.n}`} url={version.url} className="absolute inset-0 size-full border-0 bg-background" />
      {onPin ? (
        <PreviewPicker label="Place a comment pin on the preview" onCancel={() => onPin()} onPick={({ x, y }) => onPin({ x, y })} />
      ) : null}
      {draftPin ? <span aria-hidden="true" className="pointer-events-none absolute z-20 size-5 -translate-1/2 rounded-full border-2 border-background bg-primary ring-2 ring-ring"
        style={{ left: pinPosition(draftPin.x), top: pinPosition(draftPin.y) }} /> : null}
      {comments.filter((c) => c.v === version.n && c.pinned !== false).map((c) => (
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
  readonly version?: number
  readonly busy: boolean
  readonly replies?: {
    readonly drafts: Readonly<Record<number, string>>
    readonly edit: (n: number, text: string) => void
    readonly post: (n: number, text: string) => void
  }
  readonly onSend?: (n: number) => void
  readonly openThread?: string
  readonly onResolve?: (n: number) => void
}

export function CommentThreads({ version, comments, selected, onSelect, busy, replies, onSend, onResolve, openThread }: ThreadProps) {
  const comment = comments.find((c) => c.n === selected)
  const reply = comment ? replies?.drafts[comment.n] ?? "" : ""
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
            <span className="min-w-0 flex-1 truncate">{c.n}. {c.v !== version ? `v${c.v} · ` : ""}{c.text}</span>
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
          {comment.replies.map((r) => (
            <p key={r.n} className="border-l-2 border-border pl-3 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{r.by}</span> {r.text}
            </p>
          ))}
          {comment.state !== "resolved" && replies ? (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (busy || !reply.trim()) return
                replies.post(comment.n, reply)
              }}
            >
              <Input className="min-w-0 flex-1" aria-label={`Reply to comment ${comment.n}`} placeholder="Reply" maxLength={4000} value={reply} onChange={(e) => {
                replies.edit(comment.n, e.target.value)
              }} />
              <Button type="submit" size="sm" variant="outline" disabled={busy || !reply.trim()}>Reply</Button>
            </form>
          ) : null}
          {comment.state === "sent" && openThread ? (
            <Link data-story='spec/review/index.md, "Story: Comment and approve as a client"' className="text-sm font-medium" to={openThread}>Open thread</Link>
          ) : null}
          {comment.state === "open" && onResolve ? (
            <div className="flex flex-wrap gap-2">
              {comment.v === version && onSend ? (
                <Button size="sm" disabled={busy} onClick={() => onSend(comment.n)}
                  data-story='spec/review/index.md, "Story: Comment and approve as a client"' data-quint="sendToAgent">Send to agent</Button>
              ) : null}
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => onResolve(comment.n)}>No change needed</Button>
            </div>
          ) : null}
        </Card>
      ) : null}
    </>
  )
}
