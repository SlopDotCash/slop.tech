// spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client"
import {
  Badge,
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
import type { Watch } from "../../frames.vibe"
import { Link } from "../../Link.tsx"
import { navigate } from "../../location.ts"
import { agoText } from "../../money.ts"
import { attempt } from "../../run.ts"
import { may } from "../../shell/may.ts"
import { useFrame, valueOf } from "../../shell/watches.ts"
import { studioFocus, studioThread, to, type Where } from "../../shell/where.ts"
import { callTool } from "../../transport.vibe"
import { ChatScreen } from "../chat/ChatScreen.tsx"
import { CommentSchema, type CommentRow, commentVariant, isPrototypeVersion, type ReplyRow, threadOf, VersionSchema } from "./frames.ts"
import { CommentThread, PrototypeViewer } from "./Prototype.tsx"

const DesignFrameSchema = Schema.Struct({
  versions: Schema.Array(VersionSchema),
  share: Schema.Struct({
    on: Schema.Boolean,
    link: Schema.String,
    expiresDays: Schema.Number,
    opens: Schema.Number,
  }),
  comments: Schema.Array(CommentSchema),
})

type DesignFrame = Schema.Schema.Type<typeof DesignFrameSchema>

const designOf = (org: OrgId, project: ProjectId): Watch<DesignFrame> => ({
  schema: DesignFrameSchema,
  cell: { kind: "project", org, project },
  area: "review",
  key: "" as InstanceKey,
})

export function DesignScreen({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const projectId = (where.route.params.project ?? "") as ProjectId
  const canBuild = may(where.orgFrame?.role, "build")
  const live = useFrame(where.runtime, canBuild && projectId ? designOf(where.org, projectId) : undefined, "missing")
  const frame = valueOf(live)
  const [versionPick, setVersionPick] = useState<number | undefined>(undefined)
  const [selected, setSelected] = useState<number | undefined>(undefined)
  const [shareOverride, setShareOverride] = useState<boolean | undefined>(undefined)
  const [states, setStates] = useState<Readonly<Record<number, CommentRow["state"]>>>({})
  const [replies, setReplies] = useState<Readonly<Record<number, ReadonlyArray<ReplyRow>>>>({})
  const [busy, setBusy] = useState(false)

  if (where.orgFrame && !canBuild) return <EmptyState title="This account cannot open project previews." />
  if (live.kind === "waiting") return <EmptyState title="Loading the prototype" />
  const versions = [...(frame?.versions ?? [])].sort((a, b) => b.n - a.n)
  const newest = versions[0]
  if (!frame || !newest) return <ChatScreen where={where} />
  const focus = studioFocus(where)
  const thread = studioThread(where)
  const work = to.spine(where.org, projectId, "design", thread, focus)
  const editing = where.route.query.get("view") === "edit" || (!where.route.query.has("view") && (thread || focus.section || focus.revision))
  if (editing) return (
    <>
      <div className="mx-auto mb-3 flex max-w-screen-2xl justify-end text-sm">
        <Link to={work + (work.includes("?") ? "&" : "?") + "view=review"}>Versions and client comments</Link>
      </div>
      <ChatScreen where={where} />
    </>
  )

  const version = versions.find((v) => v.n === versionPick) ?? newest
  if (!isPrototypeVersion(version)) return <EmptyState title="This preview is unavailable." />
  const shareOn = shareOverride ?? frame.share.on
  const comments = frame.comments
    .filter((c) => c.v <= version.n)
    .map((c) => ({ ...c, state: states[c.n] ?? c.state, replies: [...c.replies, ...(replies[c.n] ?? [])] }))
  const active = comments.find((c) => c.n === selected)

  const run = async (tool: string, input: Record<string, unknown>, message: string, after?: () => void) => {
    setBusy(true)
    const outcome = await attempt(where.runtime, callTool(tool, { org: where.org, project: projectId, ...input }))
    setBusy(false)
    if (outcome.kind === "failed" || outcome.value.kind !== "done") {
      toast({ title: "Could not complete that", variant: "danger" })
      return undefined
    }
    after?.()
    toast({ title: message, variant: "success" })
    return outcome.value.value
  }

  const sendToAgent = async (n: number) => {
    const value = await run("review_sendToAgent", { comment: n }, `Comment ${n} sent to an agent`, () => setStates((p) => ({ ...p, [n]: "sent" })))
    const thread = threadOf(value)
    if (thread) navigate(to.chat(where.org, projectId, thread))
  }

  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section aria-label="Prototype" className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Link to={work + (work.includes("?") ? "&" : "?") + "view=edit"} className="text-sm font-medium">Edit with Chat</Link>
            <Label htmlFor="design-version">Version</Label>
            <Select id="design-version" value={String(version.n)} onValueChange={(v) => setVersionPick(Number(v))} className="w-28">
              {versions.map((v) => <SelectOption key={v.n} value={String(v.n)}>v{v.n}</SelectOption>)}
            </Select>
            <span className="text-xs text-muted-foreground">{agoText(version.minutesAgo)} ago</span>
          </div>
          <span className="text-xs text-muted-foreground">{comments.filter((c) => c.state === "open").length} open comments</span>
        </div>
        <PrototypeViewer version={version} comments={comments} selected={selected} onSelect={setSelected} />
      </section>

      <aside aria-label="Sharing and comments" className="flex flex-col gap-4">
        <Card className="gap-3 p-4">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="design-share">Share with a client</Label>
            <Switch
              id="design-share"
              checked={shareOn}
              disabled={!canBuild || busy}
              onCheckedChange={(on) => void run(on ? "review_share" : "review_stopSharing", { on }, on ? "Share link on" : "Share link off", () => setShareOverride(on))}
            />
          </div>
          {shareOn ? (
            <>
              <div className="flex items-center gap-2 rounded-md bg-muted px-2 py-1">
                <span className="min-w-0 flex-1 truncate font-mono text-xs">{frame.share.link}</span>
                <CopyButton value={frame.share.link} label="Copy share link" />
              </div>
              <span className="text-xs text-muted-foreground">
                Expires in {frame.share.expiresDays}d · opened {frame.share.opens} {frame.share.opens === 1 ? "time" : "times"} by people outside the team
              </span>
            </>
          ) : null}
        </Card>

        {active ? (
          <CommentThread
            comment={active}
            canAct={canBuild}
            busy={busy}
            onReply={(text) => void run("review_reply", { comment: active.n, text }, "Reply posted", () => setReplies((p) => ({ ...p, [active.n]: [...(p[active.n] ?? []), { by: where.viewer.name, text }] })))}
            onSend={() => void sendToAgent(active.n)}
            onResolve={() => void run("review_markNoChangeNeeded", { comment: active.n }, `Comment ${active.n} resolved`, () => setStates((p) => ({ ...p, [active.n]: "resolved" })))}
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
