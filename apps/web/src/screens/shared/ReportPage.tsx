// spec/review/index.md, "Story: Take down what breaks the rules"; spec/review/index.md, "Anyone who opens the published app may report it to staff, saying what is wrong"
import { Alert, Button, EmptyState, Label, Skeleton, Textarea } from "@repo/ui"
import { type FormEvent, useState } from "react"
import { Icon } from "../../Icon.tsx"
import { useLive } from "../../live.ts"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../runtime.vibe"
import { pageCardOf, reportPage } from "../../sharing.vibe"

const longestWhy = 500

function Brand() {
  return (
    <p className="flex items-center gap-2 font-semibold tracking-tight">
      <Icon name="brand" className="size-5.5" />
      <span>slop.tech</span>
    </p>
  )
}

export function ReportPage({ runtime, page }: { readonly runtime: AppRuntime; readonly page: string }) {
  const card = useLive(runtime, `page/${page}`, () => pageCardOf(page))
  const [why, setWhy] = useState("")
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const said = why.trim()
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (said === "") return setProblem("Say what is wrong with this page.")
    setBusy(true)
    const outcome = await attempt(runtime, reportPage(page, said))
    setBusy(false)
    if (outcome.kind === "failed") return setProblem(outcome.error?.reason ?? "The report was not sent. Try again.")
    setSent(true)
  }
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-4 pt-safe-top pb-16">
      <div className="pt-6"><Brand /></div>
      <h1 className="text-2xl font-semibold tracking-tight">Report this page</h1>
      {card.kind === "waiting" ? <Skeleton className="h-20 rounded-xl" /> : card.kind === "failed" ? (
        <EmptyState title="No app answers at this address right now">
          <p className="break-all font-mono text-sm text-muted-foreground">{page}</p>
        </EmptyState>
      ) : (
        <>
          <section aria-label="The page reported" className="flex flex-col gap-1 rounded-xl border border-border p-4">
            <p className="font-medium">{card.value.app}</p>
            {card.value.maker === "" ? null : <p className="text-sm text-muted-foreground">{`Made by ${card.value.maker}`}</p>}
            <p className="break-all font-mono text-sm text-muted-foreground">{card.value.address}</p>
          </section>
          {sent ? <p role="status">Thank you. slop.tech will look at it.</p> : (
            <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)}>
              <Label htmlFor="page-report-why">What is wrong with this page?</Label>
              <Textarea id="page-report-why" maxLength={longestWhy} value={why} onChange={(event) => setWhy(event.target.value)} />
              {problem === undefined ? null : <Alert variant="destructive">{problem}</Alert>}
              <Button type="submit" className="self-end" disabled={busy || said === ""}>Send report</Button>
            </form>
          )}
        </>
      )}
    </main>
  )
}
