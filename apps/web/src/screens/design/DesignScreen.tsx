// spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client"
import {
  Badge,
  Button,
  Card,
  CopyButton,
  EmptyState,
  Label,
  Select,
  SelectOption,
  Switch,
  useToast,
} from "@repo/ui"
import type { InstanceKey, OrgId, ProjectId } from "@vc/kit"
import { Schema } from "effect"
import { useState } from "react"
import { normalizePreviewUrl, type Watch } from "../../frames.vibe"
import { Link } from "../../Link.tsx"
import { navigate } from "../../location.ts"
import { attempt } from "../../run.ts"
import { may } from "../../shell/may.ts"
import { useFrame, valueOf } from "../../shell/watches.ts"
import { studioFocus, studioThread, to, type Where } from "../../shell/where.ts"
import { callTool } from "../../transport.vibe"
import { hostingOf } from "../chat/chatFrames.ts"
import { ChatScreen } from "../chat/ChatScreen.tsx"
import { CommentSchema, commentVariant, threadOf } from "./frames.ts"
import { CommentThread, PrototypeViewer } from "./Prototype.tsx"

const DesignFrameSchema = Schema.Struct({
  version: Schema.Int,
  approvals: Schema.Int,
  changes: Schema.Int,
  share: Schema.Struct({
    on: Schema.Boolean,
    link: Schema.String,
    threadId: Schema.optional(Schema.String),
    sha: Schema.optional(Schema.String),
    version: Schema.optional(Schema.Int),
    expiresAt: Schema.optional(Schema.Int),
    expired: Schema.optional(Schema.Boolean),
    opens: Schema.Number,
  }),
  comments: Schema.Array(CommentSchema),
})

type DesignFrame = Schema.Schema.Type<typeof DesignFrameSchema>

const designOf = (org: OrgId, project: ProjectId): Watch<DesignFrame> => ({
  schema: DesignFrameSchema,
  cell: { kind: "project", org, project },
  area: "review",
  key: "review" as InstanceKey,
})

export function DesignScreen({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const projectId = (where.route.params.project ?? "") as ProjectId
  const canBuild = may(where.orgFrame?.role, "build")
  const live = useFrame(where.runtime, canBuild && projectId ? designOf(where.org, projectId) : undefined, "missing")
  const frame = valueOf(live)
  const hosting = useFrame(where.runtime, canBuild && projectId ? hostingOf(where.org, projectId) : undefined, "missing")
  const [previewPick, setPreviewPick] = useState<string | undefined>(undefined)
  const [selected, setSelected] = useState<number | undefined>(undefined)
  const [busy, setBusy] = useState(false)

  if (where.orgFrame && !canBuild) return <EmptyState title="This account cannot open project previews." />
  if (live.kind === "waiting" || hosting.kind === "waiting") return <EmptyState title="Loading the prototype" />
  const active = valueOf(hosting)
  const focus = studioFocus(where)
  const thread = studioThread(where)
  const previews = active && !active.stopped && !active.paused ? active.previews.flatMap((row) => {
    const url = normalizePreviewUrl(row.previewUrl, row.sha, globalThis.location.hostname)
    return row.state === "Live" && row.threadId && row.sha && url ? [{ ...row, url, sha: row.sha, threadId: row.threadId }] : []
  }).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)) : []
  if (!frame || (!frame.share.on && !previews.length)) return <ChatScreen where={where} />
  const work = (view: "edit" | "review") => to.spine(where.org, projectId, "design", thread, { ...focus, view })
  const editing = where.route.query.get("view") === "edit" || (!where.route.query.has("view") && (thread || focus.section || focus.revision))
  if (editing) return (
    <>
      <div className="mx-auto mb-3 flex max-w-screen-2xl justify-end text-sm">
        <Link to={work("review")}>Versions and client comments</Link>
      </div>
      <ChatScreen where={where} />
    </>
  )

  const shareOn = frame.share.on
  const preview = shareOn ? previews.find((p) => p.threadId === frame.share.threadId && p.sha === frame.share.sha)
    : previews.find((p) => p.threadId === (previewPick ?? thread)) ?? previews[0]
  const link = shareOn && frame.share.link ? `${globalThis.location.origin}/r/${frame.share.link}` : ""
  const newRevision = !shareOn && preview && frame.share.version === frame.version && frame.share.sha && frame.share.sha !== preview.sha
  const version = preview && { n: newRevision ? frame.version + 1 : frame.version, url: preview.url }
  const currentShare = shareOn && !frame.share.expired && version && frame.share.version === frame.version
  const comments = frame.comments
  const selectedPin = comments.find((c) => c.n === selected)

  const run = async (tool: string, input: Record<string, unknown>, message: string) => {
    setBusy(true)
    const outcome = await attempt(where.runtime, callTool(tool, { org: where.org, project: projectId, ...input }))
    setBusy(false)
    if (outcome.kind === "failed" || outcome.value.kind !== "done") {
      toast({ title: "Could not complete that", variant: "danger" })
      return undefined
    }
    toast({ title: message, variant: "success" })
    return outcome.value.value
  }

  const sendToAgent = async (n: number) => {
    const value = await run("review_sendToAgent", { comment: n }, `Comment ${n} sent to an agent`)
    const thread = threadOf(value)
    if (thread) navigate(to.chat(where.org, projectId, thread))
  }

  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section aria-label="Prototype" className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Link to={work("edit")} className="text-sm font-medium">Edit with Chat</Link>
            {version ? (
              <>
                <Label htmlFor="design-version">Version {version.n}</Label>
                <Select id="design-version" value={preview?.threadId} onValueChange={setPreviewPick} disabled={shareOn || previews.length < 2} className="w-32">
                  {previews.map((p) => <SelectOption key={p.threadId} value={p.threadId}>{p.sha.slice(0, 8)}</SelectOption>)}
                </Select>
                {preview?.updatedAt ? (
                  <time className="text-xs text-muted-foreground" dateTime={new Date(preview.updatedAt).toISOString()}>
                    Updated {new Date(preview.updatedAt).toLocaleString()}
                  </time>
                ) : null}
              </>
            ) : null}
          </div>
          <span className="text-xs text-muted-foreground">{comments.filter((c) => c.state === "open").length} open comments</span>
        </div>
        {version && (!shareOn || frame.share.version === frame.version) ? (
          <PrototypeViewer version={version} comments={comments} selected={selected} onSelect={setSelected} />
        ) : <EmptyState title="The shared preview is unavailable. Turn off sharing to choose a new preview." />}
      </section>

      <aside aria-label="Sharing and comments" className="flex flex-col gap-4">
        <Card className="gap-3 p-4">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="design-share">Share with a client</Label>
            <Switch
              id="design-share"
              checked={shareOn}
              disabled={!canBuild || busy || (!shareOn && !preview)}
              onCheckedChange={(on) => void run(on ? "review_share" : "review_stopSharing",
                on ? { threadId: preview?.threadId, sha: preview?.sha } : { link: frame.share.link }, on ? "Share link on" : "Share link off")}
            />
          </div>
          {shareOn ? (
            <>
              <div className="flex items-center gap-2 rounded-md bg-muted px-2 py-1">
                {currentShare ? (
                  <>
                    <span className="min-w-0 flex-1 truncate font-mono text-xs">{link}</span>
                    <CopyButton value={link} label="Copy share link" />
                  </>
                ) : <span className="text-sm">{frame.share.expired ? "The link expired." : "The shared preview is unavailable."}</span>}
              </div>
              <span className="text-xs text-muted-foreground">
                {frame.share.expiresAt ? `Expires ${new Date(frame.share.expiresAt).toLocaleDateString()} · ` : ""}opened {frame.share.opens} {frame.share.opens === 1 ? "time" : "times"} by people outside the team
              </span>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void run(
                frame.share.expiresAt ? "review_clearExpiry" : "review_setExpiry", { link: frame.share.link },
                frame.share.expiresAt ? "Removed the link expiry" : "Link expires in seven days",
              )}>{frame.share.expiresAt ? "Remove expiry" : "Expire in seven days"}</Button>
              {currentShare ? <Link to={`/r/${frame.share.link}`} className="text-sm font-medium">Reply as a reviewer</Link> : null}
            </>
          ) : null}
        </Card>

        <span className="text-xs text-muted-foreground">{newRevision ? "Sharing this version starts a new vote." : `${frame.approvals} approved · ${frame.changes} asked for changes`}</span>
        {selectedPin ? (
          <CommentThread
            comment={selectedPin}
            canAct={canBuild}
            busy={busy}
            onSend={() => void sendToAgent(selectedPin.n)}
            onResolve={() => void run("review_markNoChangeNeeded", { comment: selectedPin.n }, `Comment ${selectedPin.n} resolved`)}
          />
        ) : comments.length > 0 ? (
          <div className="flex flex-col gap-1">
            {comments.map((c) => (
              <button
                key={c.n}
                type="button"
                onClick={() => setSelected(c.n)}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
              >
                <span className="min-w-0 flex-1 truncate">{c.n}. {c.text}</span>
                <Badge variant={commentVariant[c.state]}>{c.state}</Badge>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No comments on this version.</p>
        )}
      </aside>
    </div>
  )
}
