// spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client"
import { Alert, Badge, Button, Card, EmptyState, Input, Label, Select, SelectOption, Textarea } from "@repo/ui"
import { ReviewComment } from "@vc/kit"
import { Effect, Option, Schema, Stream } from "effect"
import { useState } from "react"
import { isPrototypeVersion, VersionSchema } from "../design/frames.ts"
import { CommentThreads, PrototypeViewer } from "../design/Prototype.tsx"
import { useLive } from "../../live.ts"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../shell/watches.ts"
import { callTool } from "../../transport.vibe"

const Verdict = Schema.Literals(["approved", "changes"])

const ReviewOpenSchema = Schema.Struct({
  project: Schema.String,
  versions: Schema.Array(VersionSchema),
  comments: Schema.Array(ReviewComment),
  posted: Schema.optional(Schema.Int),
  since: Schema.optional(Schema.Struct({ versions: Schema.Array(Schema.Number), fixed: Schema.Array(Schema.Number) })),
  me: Schema.optional(Schema.Struct({ name: Schema.String, verdict: Schema.optional(Verdict) })),
})

type ReviewOpen = Schema.Schema.Type<typeof ReviewOpenSchema>
type VerdictKind = Schema.Schema.Type<typeof Verdict>
type Loaded = { readonly kind: "open"; readonly review: ReviewOpen } | { readonly kind: "ended" } | { readonly kind: "unavailable" }

const ended: Loaded = { kind: "ended" }
const unavailable: Loaded = { kind: "unavailable" }

const loadReview = (link: string) =>
  Stream.fromEffect(
    callTool("review_openLink", { link }).pipe(
      Effect.flatMap((reply) =>
        reply.kind === "done"
          ? Effect.map(Schema.decodeUnknownEffect(ReviewOpenSchema)(reply.value), (review): Loaded => ({ kind: "open", review }))
          : Effect.succeed(reply.kind === "refused" && reply.why.kind === "Rejected" && reply.why.event !== "reviewUnavailable" ? ended : unavailable),
      ),
      Effect.catch(() => Effect.succeed(unavailable)),
    ),
  )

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
          <Input id="review-name" autoComplete="name" value={name} invalid={missing} aria-describedby={missing ? "review-name-note" : undefined} onChange={(e) => setName(e.target.value)} />
          {missing ? <span id="review-name-note" role="alert" className="text-xs text-destructive">Add your name first</span> : null}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="review-email">Email me new versions (optional)</Label>
          <Input id="review-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <Button type="submit" disabled={busy}>Continue</Button>
      </form>
    </Card>
  )
}

function ReviewBody({ runtime, link, review: initial }: { readonly runtime: AppRuntime; readonly link: string; readonly review: ReviewOpen }) {
  const [review, setReview] = useState(initial)
  const versions = [...review.versions].sort((a, b) => b.n - a.n)
  const [versionPick, setVersionPick] = useState<number | undefined>(undefined)
  const me = review.me
  const [pin, setPin] = useState({ x: 50, y: 50 })
  const [pinning, setPinning] = useState(false)
  const [selected, setSelected] = useState<number | undefined>(undefined)
  const [draft, setDraft] = useState("")
  const [notice, setNotice] = useState<{ readonly tone: "ok" | "destructive"; readonly text: string } | undefined>(undefined)
  const [busy, setBusy] = useState(false)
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

  const send = async (tool: string, input: Record<string, unknown>, ok: string) => {
    setBusy(true)
    const outcome = await attempt(runtime, callTool(tool, { link, ...input }))
    setBusy(false)
    const result = outcome.kind === "ok" && outcome.value.kind === "done"
      ? Option.getOrUndefined(Schema.decodeUnknownOption(ReviewOpenSchema)(outcome.value.value)) : undefined
    if (!result) {
      setNotice({ tone: "destructive", text: "That did not go through. Reopen the link to check whether it is still available." })
      return undefined
    }
    setReview(result)
    const posted = tool === "review_comment" ? result.posted ?? result.comments.at(-1)?.n : undefined
    setNotice({ tone: "ok", text: posted ? `Comment ${posted} posted` : ok })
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
          <Select aria-label="Version" value={String(version.n)} onValueChange={(v) => setVersionPick(Number(v))} className="w-24">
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
      {notice ? <Alert variant={notice.tone}>{notice.text}</Alert> : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <PrototypeViewer version={version} comments={comments} selected={selected} onSelect={setSelected}
          onPin={pinning ? (point) => { setPin(point); setPinning(false) } : undefined} />
        <aside aria-label="Comments" className="flex min-w-0 flex-col gap-4">
          {!me ? (
            <Identify
              busy={busy}
              onIdentify={(name, email) => void send("review_joinReview", { name, email: email || undefined }, `Thanks, ${name}`)}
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
                  setPin({ x: 50, y: 50 })
                  setPinning(false)
                  setSelected(result.posted ?? result.comments.at(-1)?.n)
                })
              }}
            >
              <Label htmlFor="review-comment">Comment {nextN}</Label>
              <Textarea id="review-comment" placeholder="What should change here?" value={draft} onChange={(e) => setDraft(e.target.value)} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button type="button" size="sm" variant="outline" aria-pressed={pinning} disabled={busy} onClick={() => setPinning(!pinning)}>
                  {pinning ? "Choose a spot on the preview" : "Pin on preview"}
                </Button>
                <Button type="submit" size="sm" disabled={busy || pinning}>Post</Button>
              </div>
            </form>
          ) : null}
          <CommentThreads
            comments={comments}
            selected={selected}
            onSelect={setSelected}
            busy={busy}
            onReply={me ? async (comment, text) => !!(await send("review_reply", { comment, text }, "Reply posted")) : undefined}
          />
        </aside>
      </div>
    </div>
  )
}

export function ReviewScreen({ runtime, link }: { readonly runtime: AppRuntime; readonly link: string }) {
  const loaded = useLive(runtime, `review/${link}`, () => loadReview(link))
  return (
    <div aria-label="Review">
      {loaded.kind === "waiting" ? (
        <>
          <h1 className="sr-only">Review</h1>
          <EmptyState title="Opening the review" />
        </>
      ) : loaded.kind === "failed" || loaded.value.kind === "unavailable" ? (
        <EmptyState title="Could not load the review. Reload the page to try again." />
      ) : loaded.value.kind === "ended" ? (
        <>
          <h1 className="sr-only">Review</h1>
          <EmptyState title="This link has ended" />
        </>
      ) : (
        <ReviewBody key={link} runtime={runtime} link={link} review={loaded.value.review} />
      )}
    </div>
  )
}
