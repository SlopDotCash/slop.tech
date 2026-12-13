// spec/review/index.md, "Story: Take down what breaks the rules"; spec/review/index.md, "Anyone who opens the published app may report it to staff, saying what is wrong"
import { Alert, Button, EmptyState, Label, Skeleton, Textarea } from "@repo/ui"
import { type IdemKey, ids, type PersonId } from "@vc/kit"
import { type FormEvent, useState } from "react"
import { Icon } from "../../Icon.tsx"
import type { NotLoaded } from "../../lists.vibe"
import { useLive } from "../../live.ts"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../runtime.vibe"
import { type PageCard, pageCardOf, reportPage } from "../../sharing.vibe"
import { LoadFailed } from "../../shell/Notices.tsx"

const longestWhy = 500

function Brand() {
  return (
    <p className="flex items-center gap-2 font-semibold tracking-tight">
      <Icon name="brand" className="size-5.5" />
      <span>slop.tech</span>
    </p>
  )
}

const closed = (failure: NotLoaded | undefined) => failure?.kind === "Forbidden" || failure?.status === 404 || failure?.status === 409

function Closed() {
  return (
    <EmptyState title="You can’t report this page">
      The page may have changed or you may not have permission. Open the page again to check.
    </EmptyState>
  )
}

function OwnApp() {
  return (
    <EmptyState title="This is your own app">
      Reports come from the people who use it. To change it or take it offline, open its project on slop.tech.
    </EmptyState>
  )
}

type Submission =
  | { readonly kind: "ready" | "sending" | "sent" | "closed" | "refused" }
  | { readonly kind: "failed"; readonly why: string; readonly idem: IdemKey }

interface FormProps {
  readonly runtime: AppRuntime
  readonly card: PageCard
  readonly why: string
  readonly onWhy: (why: string) => void
  readonly stale: string | undefined
  readonly onChanged: () => void
  readonly signedIn: boolean
}

function ReportForm({ runtime, card, why, onWhy, stale, onChanged, signedIn }: FormProps) {
  const [state, setState] = useState<Submission>({ kind: stale === card.receipt ? "refused" : "ready" })
  const said = why.trim()
  const busy = state.kind === "sending"
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || said === "") return
    const idem = state.kind === "failed" && state.why === said ? state.idem : ids.make("IdemKey")
    setState({ kind: "sending" })
    const outcome = await attempt(runtime, reportPage(card, said, idem, signedIn))
    if (outcome.kind === "ok") {
      onWhy("")
      setState({ kind: "sent" })
    } else if (outcome.error?.kind === "Unavailable" && outcome.error.status === 409) {
      if (stale === card.receipt) setState({ kind: "refused" })
      else onChanged()
    } else if (outcome.error?.kind === "Forbidden") setState({ kind: "refused" })
    else setState(closed(outcome.error) ? { kind: "closed" } : { kind: "failed", why: said, idem })
  }
  if (state.kind === "closed") return <Closed />
  return (
    <>
      <section aria-label="The page reported" className="flex flex-col gap-1 rounded-xl border border-border p-4">
        <p className="font-medium">{card.app}</p>
        {card.maker === "" ? null : <p className="text-sm text-muted-foreground">{`Made by ${card.maker}`}</p>}
        <p className="break-all font-mono text-sm text-muted-foreground">{card.address}</p>
      </section>
      {state.kind === "sent" ? <p role="status">Thank you. slop.tech will look at it.</p> : (
        <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)}>
          <Label htmlFor="page-report-why">What is wrong with this page?</Label>
          <Textarea id="page-report-why" maxLength={longestWhy} disabled={busy} value={why} onChange={(event) => onWhy(event.target.value)} />
          {stale !== undefined && stale !== card.receipt ? <Alert variant="info">This page changed while you were writing. Check it above, then send your report.</Alert> : null}
          {state.kind === "failed" ? <Alert variant="destructive">We couldn’t confirm your report. Try again.</Alert> : null}
          {state.kind === "refused" ? <Alert variant="destructive">slop.tech can’t take a report about this page from you. If you were invited to it, sign in with the account you were invited with.</Alert> : null}
          <Button type="submit" className="self-end" disabled={busy || said === ""}>Send report</Button>
        </form>
      )}
    </>
  )
}

export function ReportPage({ runtime, page, person }: { readonly runtime: AppRuntime; readonly page: string; readonly person: PersonId | undefined }) {
  const [why, setWhy] = useState("")
  const [stale, setStale] = useState<string>()
  const card = useLive(runtime, `page/${person ?? ""}/${page}/${stale ?? ""}`, () => pageCardOf(page))
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-4 pt-safe-top pb-16">
      <div className="pt-6"><Brand /></div>
      <h1 className="text-2xl font-semibold tracking-tight">Report this page</h1>
      {card.kind === "waiting" ? <Skeleton className="h-20 rounded-xl" /> : card.kind === "failed"
        ? closed(card.error) ? <Closed /> : <LoadFailed why={card.error} retry={card.retry} subject="The page" />
        : card.value.own ? <OwnApp /> : <ReportForm key={card.value.receipt} runtime={runtime} card={card.value} why={why} onWhy={setWhy} stale={stale} onChanged={() => setStale(card.value.receipt)} signedIn={person !== undefined} />}
    </main>
  )
}
