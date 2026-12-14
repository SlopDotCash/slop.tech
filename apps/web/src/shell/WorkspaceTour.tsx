// spec/identity/index.md, "Story: Sign in and stay signed in"; spec/handoff/index.md, "Story: Connect the agent I already use"; spec/chat/index.md, "Story: Talk to one chat per project"
import { Alert, Button, cn, Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@repo/ui"
import type { PersonId } from "@vc/kit"
import { useState } from "react"
import { Icon, type IconName } from "../Icon.tsx"
import { spine } from "../routes.ts"
import { attempt } from "../run.ts"
import { finishWorkspaceTour } from "../session.vibe"
import type { AppRuntime } from "./watches.ts"

const guides = {
  chat: "Describe what you want or attach a sketch. Your agent picks the next step. Send another message to steer it as it works.",
  prd: "Review the plan your agent drafts from your chat. Edit a section or ask for changes before you approve it.",
  design: "Try the preview, ask for a change in Chat, or share a version to collect feedback.",
  build: "Your agent saves changes when checks pass. Choose Merge for release to prepare a version for publishing, or ask Chat to fix a failed check.",
  ship: "Review the checked version and choose where to publish. Your app goes live only after approval.",
}

const steps = [
  { icon: "brand", title: "Your workspace", body: "Start a project with an idea or open one your team already created. Select the project name to return to your workspace." },
  ...spine.map(([place, title, icon]) => ({ title, icon, body: guides[place] })),
  { icon: "desktop", title: "Connect your computer", body: "In an open chat, choose Connect computer. Run the pairing command in your terminal, then enter the code in Chat to link your local agent." },
  { icon: "menu", title: "Revisit a version", body: "Select the project name and open Version History to review or export earlier work. Project Settings is in the same menu." },
] satisfies ReadonlyArray<{ icon: IconName; title: string; body: string }>

export default function WorkspaceTour({ runtime, person }: { readonly runtime: AppRuntime; readonly person: PersonId }) {
  const [index, setIndex] = useState(0)
  const [dismissal, setDismissal] = useState<"open" | "saving" | "failed">("open")
  const finish = async () => {
    setDismissal("saving")
    const outcome = await attempt(runtime, finishWorkspaceTour(person))
    if (outcome.kind === "failed") setDismissal("failed")
  }
  if (dismissal === "failed") return (
    <Alert className="fixed inset-x-4 bottom-4 z-50 mx-auto flex w-auto max-w-md items-center justify-between gap-2">
      Could not save your tour preference.
      <Button size="sm" variant="outline" onClick={() => void finish()}>Retry saving</Button>
    </Alert>
  )
  if (dismissal === "saving") return null
  const step = steps[index]
  if (!step) return null
  return (
    <Dialog defaultOpen onOpenChange={(open) => { if (!open) void finish() }}>
      <DialogContent closeLabel="Close tour" className="gap-5 p-4 sm:p-6">
        <div className="flex items-center justify-between gap-1 pr-8">
          {steps.map(({ icon, title }, i) => (
            <button key={title} type="button" title={title} aria-label={title} aria-current={i === index ? "step" : undefined}
              onClick={() => setIndex(i)}
              className={cn("grid size-8 min-w-0 place-items-center rounded-md text-muted-foreground hover:bg-muted", i === index && "bg-primary text-primary-foreground hover:bg-primary")}>
              <Icon name={icon} />
            </button>
          ))}
        </div>
        <div className="flex min-h-28 flex-col gap-2" aria-live="polite">
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="pr-0 text-xl">{step.title}</DialogTitle>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{index + 1} / {steps.length}</span>
          </div>
          <DialogDescription className="leading-relaxed">{step.body}</DialogDescription>
        </div>
        <div className="flex items-center gap-2">
          <DialogClose asChild><Button size="sm" variant="ghost" className="mr-auto">Skip tour</Button></DialogClose>
          {index > 0 ? <Button size="sm" variant="outline" onClick={() => setIndex(index - 1)}>Back</Button> : null}
          {index + 1 < steps.length
            ? <Button size="sm" onClick={() => setIndex(index + 1)}>Next <Icon name="arrow" /></Button>
            : <DialogClose asChild><Button size="sm">Done</Button></DialogClose>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
