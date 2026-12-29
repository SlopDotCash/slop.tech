// spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client"
import { Alert, Badge, Button, Card, EmptyState, Input, Label, Select, SelectOption, Textarea } from "@repo/ui"
import { type IdemKey, ids, ReviewComment, ReviewGrant } from "@vc/kit"
import { Effect, Option, Schema, Stream } from "effect"
import { useRef, useState } from "react"
import { isPrototypeVersion, VersionSchema } from "../design/frames.ts"
import { CommentThreads, PrototypeViewer } from "../design/Prototype.tsx"
import { quoteExpiredAt } from "../../frames.vibe"
import { useLive } from "../../live.ts"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../shell/watches.ts"
import { callTool, stopReviewEmails } from "../../transport.vibe"

const Verdict = Schema.Literals(["approved", "changes"])

const ReviewOpenSchema = Schema.Struct({
  project: Schema.String,
  grant: Schema.optional(ReviewGrant),
  fileGrantExpiresAt: Schema.optional(Schema.Int),
  reviewerKey: Schema.optional(Schema.String.check(Schema.isPattern(/^visitor:[a-f0-9]{64}$/))),
  versions: Schema.Array(VersionSchema),
  comments: Schema.Array(ReviewComment),
  posted: Schema.optional(Schema.Int),
  since: Schema.optional(Schema.Struct({ versions: Schema.Array(Schema.Number), fixed: Schema.Array(Schema.Number) })),
  me: Schema.optional(Schema.Struct({ name: Schema.String, subscribed: Schema.Boolean, verdict: Schema.optional(Verdict) })),
})

type ReviewOpen = Schema.Schema.Type<typeof ReviewOpenSchema>
type VerdictKind = Schema.Schema.Type<typeof Verdict>
type Loaded = { readonly kind: "open"; readonly review: ReviewOpen } | { readonly kind: "ended" } | { readonly kind: "unavailable" } | { readonly kind: "locked" }

const ended: Loaded = { kind: "ended" }
const unavailable: Loaded = { kind: "unavailable" }
const needsPassword = Schema.is(Schema.Struct({ passwordRequired: Schema.Literal(true) }))

const loadReview = (link: string) =>
  Stream.fromEffect(
    callTool("review_openLink", { link }).pipe(
      Effect.flatMap((reply) =>
        reply.kind === "done"
          ? needsPassword(reply.value) ? Effect.succeed<Loaded>({ kind: "locked" })
            : Effect.map(Schema.decodeUnknownEffect(ReviewOpenSchema)(reply.value), (review): Loaded => ({ kind: "open", review }))
          : Effect.succeed(reply.kind === "refused" && reply.why.kind === "Rejected" && reply.why.event !== "reviewUnavailable" ? ended : unavailable),
      ),
      Effect.catch(() => Effect.succeed(unavailable)),
    ),
  )

function ReviewPassword({ runtime, link, expired, onOpen }: {
  readonly runtime: AppRuntime
  readonly link: string
  readonly expired: boolean
  readonly onOpen: (review: ReviewOpen) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const unlock = async (password: string) => {
    if (busy || !password) return
    setBusy(true)
    setError(undefined)
    const attemptOpen = await attempt(runtime, callTool("review_openLink", { link, password }))
    const value = attemptOpen.kind === "ok" && attemptOpen.value.kind === "done" ? attemptOpen.value.value : undefined
    const review = Option.getOrUndefined(Schema.decodeUnknownOption(ReviewOpenSchema)(value))
    setBusy(false)
    if (review?.grant) onOpen(review)
    else setError(needsPassword(value) ? "Check the password. After several attempts, wait a minute and try again." :
      "Could not open this review. Check that the link is still active.")
  }
  return (
    <Card className="mx-auto w-full max-w-sm gap-4 p-5">
      <h1 className="text-lg font-semibold">Private review</h1>
      {expired ? <p role="status" className="text-sm">Your session expired. Enter the password to continue.</p> : null}
      <form className="grid gap-3" onSubmit={(e) => {
        e.preventDefault()
        const password = new FormData(e.currentTarget).get("password")
        if (typeof password === "string") void unlock(password)
      }}>
        <Label htmlFor="review-password">Password</Label>
        <Input id="review-password" name="password" type="password" autoComplete="off" required disabled={busy} maxLength={128} />
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        <Button type="submit" disabled={busy} data-story='spec/review/index.md, "Story: Comment and approve as a client"' data-quint="openLink">Open review</Button>
      </form>
    </Card>
  )
}

interface IdentifyProps {
  readonly busy: boolean
  readonly onIdentify: (name: string, email: string) => void
}

function Identify({ busy, onIdentify }: IdentifyProps) {
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [missing, setMissing] = useState(false)
  return (
    <Card className="gap-3 p-4">
      <strong className="text-sm">Who is reviewing?</strong>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) {
            setMissing(true)
            return
          }
          onIdentify(name.trim(), email.trim())
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="review-name">Your name</Label>
          <Input id="review-name" autoComplete="name" maxLength={100} value={name} invalid={missing} aria-describedby={missing ? "review-name-note" : undefined} onChange={(e) => setName(e.target.value)} />
          {missing ? <span id="review-name-note" role="alert" className="text-xs text-destructive">Add your name first</span> : null}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="review-email">Email me new versions (optional)</Label>
          <Input id="review-email" type="email" maxLength={254} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <Button type="submit" disabled={busy}>Continue</Button>
      </form>
    </Card>
  )
}

function EmailPreference({ subscribed, busy, onSave, onStop }: {
  readonly subscribed: boolean
  readonly busy: boolean
  readonly onSave: (email: string) => void
  readonly onStop: () => void
}) {
  const [editing, setEditing] = useState(false)
  if (subscribed) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        Version emails on
        <Button size="sm" variant="ghost" disabled={busy} onClick={onStop}>Stop emailing me</Button>
      </div>
    )
  }
  if (!editing) return <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(true)}>Email me new versions</Button>
  return (
    <form className="flex flex-col gap-2" onSubmit={(event) => {
      event.preventDefault()
      const email = new FormData(event.currentTarget).get("email")
      if (!busy && typeof email === "string" && email.trim()) onSave(email.trim())
    }}>
      <Label htmlFor="review-email">Email me new versions</Label>
      <Input id="review-email" name="email" type="email" required maxLength={254} autoComplete="email" disabled={busy} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setEditing(false)}>Cancel</Button>
        <Button type="submit" size="sm" disabled={busy}>Save email</Button>
      </div>
    </form>
  )
}

export function StopReviewEmails({ runtime, hash }: { readonly runtime: AppRuntime; readonly hash: string }) {
  const [request, setRequest] = useState<{ readonly hash: string; readonly status: "pending" | "stopped" | "failed" }>()
  const status = request?.hash === hash ? request.status : undefined
  const token = hash.slice(1)
  if (!/^[a-f0-9]{64}$/.test(token)) return <h1>This email link is incomplete. Open the link in your latest version email.</h1>
  if (status === "stopped") return <h1 role="status">Version emails stopped</h1>
  const confirm = async () => {
    setRequest({ hash, status: "pending" })
    const result = await attempt(runtime, stopReviewEmails(token))
    setRequest((current) => current?.hash === hash ? { hash, status: result.kind === "ok" ? "stopped" : "failed" } : current)
  }
  return (
    <Card className="mx-auto w-full max-w-sm gap-3 p-5">
      <h1 className="text-lg font-semibold">Stop version emails?</h1>
      <p className="text-sm text-muted-foreground">This stops new version emails for one review. Your comments and verdict will stay.</p>
      {status === "failed" ? <Alert variant="destructive">Could not confirm the change. Try again or use the link from your latest email.</Alert> : null}
      <Button disabled={status === "pending"} onClick={() => void confirm()}>Stop emailing me</Button>
    </Card>
  )
}

function ReviewBody({ runtime, link, review: initial }: { readonly runtime: AppRuntime; readonly link: string; readonly review: ReviewOpen | undefined }) {
  const [review, setReview] = useState(initial)
  const [grantRejected, setGrantRejected] = useState(false)
  const [versionPick, setVersionPick] = useState<number | undefined>(undefined)
  const [pin, setPin] = useState<{ x: number; y: number }>()
  const [pinning, setPinning] = useState(false)
  const commentFieldRef = useRef<HTMLTextAreaElement>(null)
  const attemptsRef = useRef(new Map<string, { readonly signature: string; readonly key: IdemKey }>())
  const [selected, setSelected] = useState<number | undefined>(undefined)
  const [draft, setDraft] = useState("")
  const [replies, setReplies] = useState<Readonly<Record<number, string>>>({})
  const [notice, setNotice] = useState<{ readonly tone: "ok" | "destructive"; readonly text: string; readonly checkReview?: boolean }>()
  const [busy, setBusy] = useState(false)
  const deadline = review?.fileGrantExpiresAt
  const expiry = useLive(runtime, `review-file/${deadline}`, () => deadline === undefined ? Stream.empty : quoteExpiredAt(deadline))
  const expired = grantRejected || (!busy && expiry.kind === "value")
  if (!review || expired) {
    return <ReviewPassword runtime={runtime} link={link} expired={expired} onOpen={(next) => {
      if (!review?.reviewerKey || next.reviewerKey !== review.reviewerKey || !next.me ||
          review.versions[0]?.n !== next.versions[0]?.n) {
        setDraft("")
        setReplies({})
        setPin(undefined)
        setPinning(false)
        attemptsRef.current.clear()
        setSelected(undefined)
        setVersionPick(undefined)
      }
      setNotice(undefined)
      setGrantRejected(false)
      setReview(next)
    }} />
  }
  const me = review.me
  const versions = [...review.versions].sort((a, b) => b.n - a.n)
  const newest = versions[0]
  if (!newest) {
    return (
      <>
        <h1 className="sr-only">Review</h1>
        <EmptyState title="This link has ended" />
      </>
    )
  }
  const version = versions.find((v) => v.n === versionPick) ?? newest
  if (!isPrototypeVersion(version)) return <EmptyState title="This preview is unavailable." />
  const comments = review.comments.filter((c) => c.v <= version.n)
  const nextN = Math.max(0, ...comments.map((c) => c.n)) + 1

  const send = async (tool: string, input: Record<string, unknown>, ok: string, subscribed?: boolean) => {
    setBusy(true)
    const slot = tool === "review_comment" ? "comment"
      : tool === "review_reply" && typeof input.comment === "number" ? `reply/${input.comment}` : undefined
    let key: IdemKey | undefined
    if (slot) {
      const previous = attemptsRef.current.get(slot)
      const signature = JSON.stringify(input)
      key = previous?.signature === signature ? previous.key : ids.make("IdemKey")
      attemptsRef.current.set(slot, { signature, key })
    }
    const outcome = await attempt(runtime, callTool(tool, { link, ...(review.grant && { grant: review.grant }), ...input }, key))
    setBusy(false)
    const rejection = outcome.kind === "ok" && outcome.value.kind === "refused" && outcome.value.why.kind === "Rejected"
      ? outcome.value.why.event : undefined
    if (review.grant && rejection === "reviewGrantExpired") {
      setGrantRejected(true)
      return undefined
    }
    if (slot && rejection === "review") {
      setNotice({ tone: "destructive", text: "That did not go through. The version may have changed, or the link or thread may have closed. Your draft is still here.", checkReview: true })
      return undefined
    }
    const result = outcome.kind === "ok" && outcome.value.kind === "done"
      ? Option.getOrUndefined(Schema.decodeUnknownOption(ReviewOpenSchema)(outcome.value.value)) : undefined
    const posted = tool === "review_comment" ? result?.comments.find((c) => c.n === result.posted) : undefined
    const answered = tool === "review_reply" ? result?.comments.find((c) => c.n === input.comment) : undefined
    if (!result?.me || (subscribed !== undefined && result.me.subscribed !== subscribed) ||
        (input.version !== undefined && Math.max(...result.versions.map((v) => v.n)) !== input.version) ||
        (input.verdict !== undefined && result.me.verdict !== input.verdict) ||
        (tool === "review_reply" && !answered?.replies.some((r) => r.n === result.posted && r.by === me?.name && r.text === input.text)) ||
        (tool === "review_comment" && (!posted || posted.v !== input.version || posted.text !== input.text || posted.by !== me?.name))) {
      setNotice({ tone: "destructive", text: slot
        ? "We couldn’t confirm delivery. Your draft is still here. Try sending it again."
        : input.verdict !== undefined ? "We couldn’t confirm your verdict. Check the current version before deciding again."
        : "That did not go through.", checkReview: !slot })
      return undefined
    }
    if (slot) attemptsRef.current.delete(slot)
    setReview(result)
    setNotice({ tone: "ok", text: posted ? `Comment ${posted.n} posted` : ok })
    return result
  }

  const verdict = async (value: VerdictKind) => {
    if (!me) return
    const tool = me.verdict ? "review_changeVerdict" : value === "approved" ? "review_approve" : "review_wantChanges"
    await send(tool, { verdict: value, version: version.n }, value === "approved" ? `You approved v${version.n}` : "You asked for changes")
  }

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h1 className="text-lg font-semibold tracking-tight wrap-anywhere">{review.project}</h1>
          <Select aria-label="Version" value={String(version.n)} onValueChange={(v) => {
            setPinning(false)
            setVersionPick(Number(v))
          }} className="w-24">
            {versions.map((v) => <SelectOption key={v.n} value={String(v.n)}>v{v.n}</SelectOption>)}
          </Select>
        </div>
        {me && version.n === newest.n ? (
          me.verdict ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={me.verdict === "approved" ? "success" : "warning"} dot>{me.verdict === "approved" ? `You approved v${version.n}` : "You asked for changes"}</Badge>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void verdict(me.verdict === "approved" ? "changes" : "approved")}>Change my verdict</Button>
            </div>
          ) : (
            <div role="group" aria-label={`Your verdict on version ${version.n}`} className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => void verdict("approved")}>Looks good</Button>
              <Button variant="outline" disabled={busy} onClick={() => void verdict("changes")}>Needs changes</Button>
            </div>
          )
        ) : null}
      </header>

      {review.since && (review.since.versions.length > 0 || review.since.fixed.length > 0) ? (
        <Alert variant="info">
          What changed since your last visit: {review.since.versions.map((n) => `v${n}`).join(", ") || "no new versions"}
          {review.since.fixed.length > 0 ? ` · fixed comment ${review.since.fixed.join(", ")}` : ""}
        </Alert>
      ) : null}
      {notice ? (
        <Alert variant={notice.tone}>
          {notice.text}
          {notice.checkReview ? <> <a href={`/r/${link}`} target="_blank" rel="noopener noreferrer" className="underline">Check the current review in a new tab</a></> : null}
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <PrototypeViewer version={version} comments={comments} selected={selected} onSelect={setSelected}
          draftPin={version.n === newest.n ? pin : undefined}
          onPin={pinning && version.n === newest.n ? (point) => {
            setPin(point)
            setPinning(false)
            commentFieldRef.current?.focus()
          } : undefined} />
        <aside aria-label="Comments" className="flex min-w-0 flex-col gap-4">
          {!me ? (
            <Identify
              busy={busy}
              onIdentify={(name, email) => void send("review_joinReview", { name, email: email || undefined }, `Thanks, ${name}`, !!email)}
            />
          ) : version.n === newest.n ? (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                const text = draft.trim()
                if (busy || pinning || !text) return
                void send("review_comment", { text, version: version.n, ...pin }, "Comment posted").then((result) => {
                  if (!result) return
                  setDraft((current) => current === draft ? "" : current)
                  setPin(undefined)
                  setPinning(false)
                  setSelected(result.posted)
                })
              }}
            >
              <Label htmlFor="review-comment">Comment {nextN}</Label>
              <Textarea ref={commentFieldRef} id="review-comment" maxLength={4000} placeholder="What should change here?" value={draft} onChange={(e) => setDraft(e.target.value)} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button type="button" size="sm" variant="outline" aria-pressed={pinning} disabled={busy} onClick={() => {
                  if (pin || pinning) commentFieldRef.current?.focus()
                  if (pin) setPin(undefined)
                  else setPinning(!pinning)
                }}>
                  {pin ? "Remove pin" : pinning ? "Cancel pin" : "Pin on preview"}
                </Button>
                <Button
                  type="submit" size="sm" disabled={busy || pinning || !draft.trim()}
                  data-story='spec/review/index.md, "Story: Comment and approve as a client"'
                  data-quint="comment"
                >Post</Button>
              </div>
            </form>
          ) : null}
          {me ? (
            <EmailPreference
              key={String(me.subscribed)}
              subscribed={me.subscribed}
              busy={busy}
              onSave={(email) => void send("review_addEmail", { email }, "Version emails enabled", true)}
              onStop={() => void send("review_stopEmail", {}, "Version emails stopped", false)}
            />
          ) : null}
          <CommentThreads
            version={version.n}
            comments={comments}
            selected={selected}
            onSelect={setSelected}
            busy={busy}
            replies={me ? {
              drafts: replies,
              edit: (n, text) => setReplies((old) => ({ ...old, [n]: text })),
              post: (n, text) => {
                void send("review_reply", { comment: n, text: text.trim() }, "Reply posted").then((sent) => {
                  if (sent) setReplies((old) => old[n] === text ? { ...old, [n]: "" } : old)
                })
              },
            } : undefined}
          />
        </aside>
      </div>
    </div>
  )
}

export function ReviewScreen({ runtime, link }: { readonly runtime: AppRuntime; readonly link: string }) {
  const [retry, setRetry] = useState(0)
  const loaded = useLive(runtime, `review/${link}/${retry}`, () => loadReview(link))
  return (
    <div aria-label="Review">
      {loaded.kind === "waiting" ? (
        <>
          <h1 className="sr-only">Review</h1>
          <EmptyState title="Opening the review" />
        </>
      ) : loaded.kind === "failed" || loaded.value.kind === "unavailable" ? (
        <EmptyState title="Could not load the review.">
          <Button onClick={() => setRetry((n) => n + 1)}>Try again</Button>
        </EmptyState>
      ) : loaded.value.kind === "ended" ? (
        <>
          <h1 className="sr-only">Review</h1>
          <EmptyState title="This link has ended" />
        </>
      ) : (
        <ReviewBody key={link} runtime={runtime} link={link} review={loaded.value.kind === "open" ? loaded.value.review : undefined} />
      )}
    </div>
  )
}
