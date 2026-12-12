// spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client"
import { Badge, Button, Card, Input } from "@repo/ui"
import { useState } from "react"
import { PreviewFrame } from "../PreviewFrame.tsx"
import { type CommentRow, commentVariant, type VersionRow } from "./frames.ts"

interface ViewerProps {
  readonly version: Pick<VersionRow, "n" | "url">
  readonly comments: ReadonlyArray<CommentRow>
  readonly selected: number | undefined
  readonly onSelect: (n: number) => void
  readonly onPin?: (point: { x: number; y: number }) => void
}

export function PrototypeViewer({ version, comments, selected, onSelect, onPin }: ViewerProps) {
  return (
    <div className="relative overflow-hidden rounded-lg border border-border bg-muted">
      <PreviewFrame title={`Prototype version ${version.n}`} url={version.url} className="block aspect-video w-full border-0 bg-background" />
      {onPin ? (
        <button
          type="button"
          className="absolute inset-0 cursor-crosshair"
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
          onClick={() => onSelect(c.n)}
          style={{ left: `${c.x}%`, top: `${c.y}%` }}
          className="absolute -mt-6 flex size-6 cursor-pointer items-center justify-center rounded-full bg-info font-mono text-xs font-semibold text-primary-foreground shadow-md aria-pressed:ring-2 aria-pressed:ring-ring"
        >
          {c.n}
        </button>
      ))}
    </div>
  )
}

interface ThreadProps {
  readonly comment: CommentRow
  readonly canAct: boolean
  readonly busy: boolean
  readonly onReply?: (text: string) => void
  readonly onSend?: () => void
  readonly onResolve?: () => void
}

export function CommentThread({ comment, canAct, busy, onReply, onSend, onResolve }: ThreadProps) {
  const [reply, setReply] = useState("")
  return (
    <Card className="gap-3 p-4" aria-label={`Comment ${comment.n}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-medium">
          <span className="flex size-5 items-center justify-center rounded-full bg-info font-mono text-xs text-primary-foreground">{comment.n}</span>
          {comment.by}
        </span>
        <Badge variant={commentVariant[comment.state]} dot>{comment.state}</Badge>
      </div>
      <p className="text-sm">{comment.text}</p>
      {comment.replies.map((r) => (
        <p key={`${r.by}:${r.text}`} className="border-l-2 border-border pl-3 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{r.by}</span> {r.text}
        </p>
      ))}
      {comment.state !== "resolved" && onReply ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (reply.trim()) {
              onReply(reply.trim())
              setReply("")
            }
          }}
        >
          <Input aria-label={`Reply to comment ${comment.n}`} placeholder="Reply" value={reply} onChange={(e) => setReply(e.target.value)} />
          <Button type="submit" size="sm" variant="outline" disabled={busy}>Reply</Button>
        </form>
      ) : null}
      {canAct && comment.state === "open" ? (
        <div className="flex flex-wrap gap-2">
          {onSend ? <Button size="sm" disabled={busy} onClick={onSend}>Send to agent</Button> : null}
          {onResolve ? <Button size="sm" variant="ghost" disabled={busy} onClick={onResolve}>No change needed</Button> : null}
        </div>
      ) : null}
    </Card>
  )
}
