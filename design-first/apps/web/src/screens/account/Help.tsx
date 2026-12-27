// spec/web/index.md, "Story: Choose what I see"
import { Button, Disclosure, Label, Textarea } from "@repo/ui"
import { ids, type IdemKey } from "@vc/kit"
import { type FormEvent, useRef, useState } from "react"
import { askSupport } from "../../account.vibe"
import type { NotLoaded } from "../../lists.vibe"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../runtime.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { to } from "../../routes.ts"
import type { Viewer } from "../../session.vibe"

const answers: ReadonlyArray<readonly [string, string]> = [
  ["What are points?", "A point covers $0.30 of usage. Generation costs 2.5 times Surplus cost. Compute costs 1.8 times provider cost. Failed and stopped attempts still pay for usage. Direct edits, Undo and sharing are free."],
  ["What happens when points run out?", "Paid work stops. Pro and Business subscribers can buy extra points in Billing. Your work stays readable, shareable and downloadable. Pending receipts must settle before more paid work."],
  ["How do I change one part of my design?", "On Design, switch to Comment, click the part and say what you want. Your comments wait in the chat until you press Send. To fix a word or remove something, choose Edit text or Delete: both are instant and free."],
  ["What is a story?", "A story is one thing a person does in your app, written as steps. Change a story and the design follows. Delete something from the design and the step that needed it goes too."],
  ["Can I get back something I changed?", "Yes. Undo at the top of a project takes back the last change. Version history, in the project's menu, lists every change and can bring any of them back."],
  ["How do I work with other people?", "In People, make a team and add people by email. Adding people is free, and a team has no seats."],
  ["How do I cancel?", "In Plan and billing, press Cancel plan and confirm. Your plan runs to the end of the period you paid for, and nothing you made is deleted."],
]

function problem(error: NotLoaded | undefined) {
  if (error?.kind === "Forbidden") return "Sign in again to send your question."
  if (error?.code === "delivery_pending") return "Your question may already be on its way. Try again to check without sending it twice."
  if (error?.status !== 429) return "We couldn’t confirm delivery. Try again."
  if (!error.retryAfter) return "You’ve reached the sending limit. Try again later."
  const minutes = Math.ceil(error.retryAfter / 60)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  const wait = [hours ? `${hours} hour${hours === 1 ? "" : "s"}` : "", rest ? `${rest} minute${rest === 1 ? "" : "s"}` : ""].filter(Boolean).join(" ")
  return `You’ve reached the sending limit. Try again in ${wait}.`
}

type Submission =
  | { readonly kind: "ready" | "empty" | "sending" | "sent" | "queued" }
  | { readonly kind: "failed"; readonly question: string; readonly idem: IdemKey; readonly reason: string }

export function Help({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const [question, setQuestion] = useState("")
  const [submission, setSubmission] = useState<Submission>({ kind: "ready" })
  const busy = submission.kind === "sending"
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const text = question.trim()
    if (text === "") {
      setSubmission({ kind: "empty" })
      inputRef.current?.focus()
      return
    }
    const idem = submission.kind === "failed" && submission.question === text ? submission.idem : ids.make("IdemKey")
    setSubmission({ kind: "sending" })
    const reply = await attempt(runtime, askSupport(text, idem))
    if (reply.kind === "failed") {
      return setSubmission({ kind: "failed", question: text, idem, reason: problem(reply.error) })
    }
    setQuestion("")
    setSubmission({ kind: reply.value })
  }
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Help</h1>
      <div className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
        {answers.map(([questionText, answer]) => (
          <Disclosure key={questionText} summary={questionText} className="p-4">
            <p className="pt-2 text-muted-foreground">{answer}</p>
          </Disclosure>
        ))}
      </div>
      <section data-story='spec/web/index.md, "Story: Choose what I see"' aria-labelledby="ask" className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <h2 id="ask" className="text-lg font-semibold tracking-tight">Ask a person</h2>
        {submission.kind === "sent" || submission.kind === "queued" ? (
          <>
            <p role="status">{submission.kind === "sent" ? `Thanks. A person will reply to ${viewer.email} within one working day.` : `Your question is queued for delivery. We’ll reply to ${viewer.email}.`}</p>
            <div><Button type="button" variant="outline" onClick={() => setSubmission({ kind: "ready" })}>Write another</Button></div>
          </>
        ) : (
          <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)} noValidate>
            <Label htmlFor="help-text" className="sr-only">Your question</Label>
            <Textarea
              ref={inputRef}
              id="help-text"
              rows={3}
              value={question}
              maxLength={4000}
              readOnly={busy}
              aria-invalid={submission.kind === "empty" || undefined}
              aria-describedby={submission.kind === "empty" ? "help-error help-note" : "help-note"}
              placeholder="What are you trying to do?"
              onChange={(event) => {
                setQuestion(event.target.value)
                if (submission.kind === "empty") setSubmission({ kind: "ready" })
              }}
            />
            {submission.kind === "empty" ? <p id="help-error" role="alert" className="text-sm text-destructive">Write a few words first.</p> : null}
            {submission.kind === "failed" ? (
              <p role="alert" className="text-sm">{submission.reason} You can also email <a href="mailto:help@slop.tech">help@slop.tech</a>.</p>
            ) : null}
            <p id="help-note" className="text-sm text-muted-foreground">Please leave out passwords and payment details.</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-muted-foreground">We reply to {viewer.email} within one working day.</span>
              <Button type="submit" size="sm" disabled={busy} loading={busy}><Icon name="arrow" />{busy ? "Sending" : "Send"}</Button>
            </div>
          </form>
        )}
      </section>
      <p className="text-sm text-muted-foreground"><Link to={to.place("privacy")}>What we keep about your work</Link></p>
    </div>
  )
}
