// spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client"
import {
  Button,
  Card,
  CopyButton,
  EmptyState,
  Input,
  Label,
  Select,
  SelectOption,
  Switch,
  useToast,
} from "@repo/ui"
import { ids, type ProjectId } from "@vc/kit"
import { Schema, Stream } from "effect"
import { useState } from "react"
import { quoteExpiredAt } from "../../frames.vibe"
import { Link } from "../../Link.tsx"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { attempt } from "../../run.ts"
import { may } from "../../shell/may.ts"
import { useFrame, valueOf } from "../../shell/watches.ts"
import { studioFocus, studioSelection, studioThread, to, type Where } from "../../shell/where.ts"
import { launchTool } from "../../transport.vibe"
import { hostingOf } from "../chat/chatFrames.ts"
import { ChatScreen } from "../chat/ChatScreen.tsx"
import { useDelegation } from "../useDelegation.ts"
import { designOf, designPreviews, type DesignFrame } from "./frames.ts"
import { CommentThreads, PrototypeViewer } from "./Prototype.tsx"

const shareToken = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))
const isShareLink = Schema.is(shareToken)
const opened = Schema.is(Schema.Struct({ linkOpens: Schema.Literal(true), link: shareToken }))
const published = Schema.is(Schema.Struct({
  linkOpens: Schema.Literal(true), link: shareToken, threadId: Schema.String, sha: Schema.String, version: Schema.Int,
}))
const closed = Schema.is(Schema.Struct({ linkOpens: Schema.Literal(false) }))

function ShareAccess({ on, busy, change }: {
  readonly on: boolean
  readonly busy: boolean
  readonly change: (password?: string) => void
}) {
  const [password, setPassword] = useState("")
  const invalid = !!password && password.trim().length < 12
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="design-share">Share with a client</Label>
        <Switch id="design-share" checked={on} disabled={busy || (!on && invalid)}
          onCheckedChange={() => change(on ? undefined : password || undefined)} />
      </div>
      {!on ? (
        <div className="grid gap-1.5">
          <Label htmlFor="share-password">Password (optional)</Label>
          <Input id="share-password" type="password" autoComplete="new-password" value={password} maxLength={128}
            disabled={busy} aria-describedby="share-access" onChange={(e) => setPassword(e.target.value)} />
          <span id="share-access" className="text-xs text-muted-foreground">{invalid ? "Use at least 12 characters." :
            password ? "Send the password separately." : "Anyone with the link can view and comment."}</span>
        </div>
      ) : null}
    </>
  )
}

function SharedReview({ where, project, frame, current, busy, changeExpiry }: {
  readonly where: Where
  readonly project: ProjectId
  readonly frame: DesignFrame
  readonly current: string | undefined
  readonly busy: boolean
  readonly changeExpiry: (remove: boolean) => void
}) {
  const { share } = frame
  const { link, threadId, sha, expiresAt } = share
  const [retry, setRetry] = useState(0)
  const expiry = useLive(where.runtime, `review-expiry/${expiresAt}`, () =>
    expiresAt === undefined ? Stream.empty : quoteExpiredAt(expiresAt))
  const expired = share.expired || expiry.kind === "value"
  const remove = expiresAt !== undefined && !expired
  const check = !!current && !expired && !busy
  const result = useLive(where.runtime, check
    ? `publication/${where.viewer.id}/${where.org}/${project}/${link}/${threadId}/${sha}/${frame.version}/${expiresAt}/${current}/${retry}`
    : "publication/inactive", () => check
    ? Stream.fromEffect(launchTool(where.viewer.id, "review_readReview", { org: where.org, project, link }))
    : Stream.empty)
  const receipt = result.kind === "value" && result.value.kind === "done" ? result.value.value : undefined
  const ready = check && published(receipt) && receipt.link === link && receipt.threadId === threadId &&
    receipt.sha === sha && receipt.version === frame.version
  const url = `${globalThis.location.origin}/r/${link}`
  return (
    <>
      <div className="flex items-center gap-2 rounded-md bg-muted px-2 py-1">
        {ready ? (
          <>
            <span className="min-w-0 flex-1 truncate font-mono text-xs">{url}</span>
            <CopyButton value={url} label="Copy share link" />
          </>
        ) : (
          <span className="text-sm" role="status">
            {!current ? "The shared preview is unavailable." : expired ? "The link expired." :
              busy || result.kind === "waiting" ? "Checking the share link…" : "Could not verify the link. Check again or turn sharing off and back on."}
          </span>
        )}
      </div>
      {check && !ready && result.kind !== "waiting" ? (
        <Button variant="outline" size="sm" onClick={() => setRetry((n) => n + 1)}>Check again</Button>
      ) : null}
      <span className="text-xs text-muted-foreground">
        {share.passwordProtected ? "Password required · " : ""}
        {ready && expiresAt ? `Expires ${new Date(expiresAt).toLocaleDateString()} · ` : ""}opened {share.opens} {share.opens === 1 ? "time" : "times"} by people outside the team
      </span>
      {expired && current ? (
        <p className="text-sm">
          Renewing lets anyone with {share.passwordProtected ? "the link and password" : "the link"} view and comment on v{frame.version}.
          <span className="mt-1 block font-mono text-xs wrap-anywhere">{url}</span>
        </p>
      ) : null}
      {current ? (
        <Button key={`${link}/${expiresAt}/${expired}`} variant="outline" size="sm" disabled={busy || (!expired && !ready)} onClick={() => changeExpiry(remove)}>
          {expired ? "Renew for seven days" : remove ? "Remove expiry" : "Expire in seven days"}
        </Button>
      ) : null}
      {ready ? <Link to={`/r/${link}`} className="text-sm font-medium">Reply as a reviewer</Link> : null}
    </>
  )
}

export function DesignScreen({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const projectId = (where.route.params.project ?? "") as ProjectId
  const canBuild = may(where.orgFrame?.role, "build")
  const live = useFrame(where.runtime, canBuild && projectId ? designOf(where.org, projectId) : undefined, "missing")
  const frame = valueOf(live)
  const hosting = useFrame(where.runtime, canBuild && projectId ? hostingOf(where.org, projectId) : undefined, "missing")
  const [selected, setSelected] = useState<number | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const previews = designPreviews(valueOf(hosting))
  const shareOn = frame?.share.on
  const { selected: requestedThread, revision, invalid } = studioSelection(where)
  const pinned = requestedThread !== undefined || revision !== undefined
  const matches = pinned ? previews.filter((p) =>
    (requestedThread === undefined || p.threadId === requestedThread) &&
    (revision === undefined || p.sha === revision)) : previews
  const preview = frame && shareOn ? previews.find((p) => p.threadId === frame.share.threadId && p.sha === frame.share.sha) : matches[0]
  const expected = canBuild && frame && preview && preview.sha === frame.share.sha &&
    preview.threadId === frame.share.threadId && frame.version === frame.share.version
    ? { version: frame.version, sha: preview.sha, threadId: preview.threadId } : undefined
  const pin = frame?.comments.find((comment) => comment.n === selected)
  const delegation = useDelegation(where, setBusy, (request, thread) => {
    if (request.tool !== "review_sendToAgent" || !expected || !pin || pin.n !== request.input.comment) return false
    const source = request.input.expected
    return pin.v === expected.version && source.version === expected.version &&
      source.sha === expected.sha && source.threadId === expected.threadId &&
      (pin.state === "open" || (pin.state === "sent" && thread !== undefined && pin.thread === thread))
  })

  if (where.orgFrame && !canBuild) return <EmptyState title="This account cannot open project previews." />
  if (live.kind === "waiting" || hosting.kind === "waiting") return <EmptyState title="Loading the prototype" />
  const focus = studioFocus(where)
  const thread = studioThread(where)
  const views = where.route.query.getAll("view")
  const review = views[0] === "review"
  const available = !!frame && (shareOn || previews.length > 0)
  const recovery = () => (
    <EmptyState title="This review link no longer identifies an available preview.">
      <Link to={available ? to.spine(where.org, projectId, "design", undefined, { view: "review" }) : to.chat(where.org, projectId)}>
        {shareOn ? "Open current review" : available ? "Choose a current preview" : "Back to Chat"}
      </Link>
    </EmptyState>
  )
  if (views.length > 1 || (views.length && !review && views[0] !== "edit")) return recovery()
  if (review && !available) return recovery()
  const work = (view: "edit" | "review", target?: (typeof previews)[number]) =>
    to.spine(where.org, projectId, "design", target?.threadId ?? thread, {
      ...(!target || target.threadId === thread ? focus : {}),
      revision: target?.sha ?? focus.revision,
      view,
    })
  const editing = views[0] === "edit" || (!review && (thread || focus.section || focus.revision))
  if (!frame || !available || editing) return (
    <div className="mx-auto flex min-h-full max-w-screen-2xl flex-col xl:h-full">
      {available ? (
        <div className="mb-3 flex shrink-0 justify-end text-sm">
          <Link to={work("review")}>Versions and client comments</Link>
        </div>
      ) : null}
      <ChatScreen where={where} />
    </div>
  )

  if (invalid || (pinned && (matches.length !== 1 || preview !== matches[0] || (shareOn && frame.share.version !== frame.version)))) {
    return recovery()
  }
  const selectPreview = (id: string) => {
    const next = previews.find((p) => p.threadId === id)
    if (next && !shareOn) navigate(work("review", next))
  }
  const newRevision = !shareOn && preview && frame.share.version === frame.version && frame.share.sha && frame.share.sha !== preview.sha
  const version = preview && { n: newRevision ? frame.version + 1 : frame.version, url: preview.url }
  const currentShare = isShareLink(frame.share.link) && frame.share.version === frame.version ? version?.url : undefined
  const comments = frame.comments
  const savedThread = canBuild && pin?.state === "sent" && ids.parse("ThreadId", pin.thread)

  const run = async (tool: string, input: Record<string, unknown>, message: string) => {
    setBusy(true)
    const outcome = await attempt(where.runtime, launchTool(where.viewer.id, tool, { org: where.org, project: projectId, ...input }))
    setBusy(false)
    if (outcome.kind === "failed" || outcome.value.kind !== "done" ||
      (tool === "review_share" && !opened(outcome.value.value)) ||
      ((tool === "review_setExpiry" || tool === "review_clearExpiry") &&
        (!opened(outcome.value.value) || outcome.value.value.link !== input.link)) ||
      (tool === "review_stopSharing" && !closed(outcome.value.value))) {
      toast({ title: "Could not complete that", variant: "danger" })
      return undefined
    }
    toast({ title: message, variant: "success" })
    return outcome.value.value
  }

  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section aria-label="Prototype" className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Link to={work("edit", preview)} className="text-sm font-medium">Edit with Chat</Link>
            {version ? (
              <>
                <Label htmlFor="design-version">Version {version.n}</Label>
                <Select id="design-version" value={preview?.threadId} onValueChange={selectPreview} disabled={shareOn || previews.length < 2} className="w-32">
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

      <aside ref={canBuild ? delegation.container : undefined} aria-label="Sharing and comments" className="flex min-w-0 flex-col gap-4">
        <Card className="gap-3 p-4">
          <ShareAccess key={`${projectId}/${preview?.threadId}/${preview?.sha}/${frame.share.link}`}
            on={frame.share.on} busy={!canBuild || busy || (!shareOn && !preview)}
            change={(password) => void (shareOn
              ? run("review_stopSharing", { link: frame.share.link }, "Share link off")
              : run("review_share", { threadId: preview?.threadId, sha: preview?.sha, ...(password && { password }) }, "Share link on"))} />
          {shareOn ? (
            <SharedReview
              where={where}
              project={projectId}
              frame={frame}
              current={currentShare}
              busy={busy}
              changeExpiry={(remove) => void run(
                remove ? "review_clearExpiry" : "review_setExpiry", { link: frame.share.link },
                remove ? "Removed the link expiry" : "Link expires in seven days",
              )}
            />
          ) : null}
        </Card>

        <span className="text-xs text-muted-foreground">{newRevision ? "Sharing this version starts a new vote." : `${frame.approvals} approved · ${frame.changes} asked for changes`}</span>
        <CommentThreads
          version={version?.n}
          comments={comments}
          selected={selected}
          onSelect={setSelected}
          busy={busy}
          openThread={savedThread ? to.chat(where.org, projectId, savedThread) : undefined}
          onSend={expected ? (comment) => void delegation.send({ tool: "review_sendToAgent", input: { comment, expected } }) : undefined}
          onResolve={canBuild ? (n) => void run("review_markNoChangeNeeded", { comment: n }, `Comment ${n} resolved`) : undefined}
        />
      </aside>
    </div>
  )
}
