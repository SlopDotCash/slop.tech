// spec/identity/index.md, "Story: Sign in and stay signed in"; spec/handoff/index.md, "Story: Connect the agent I already use"; spec/chat/index.md, "Story: Talk to one chat per project"
import { Alert, Button, Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@repo/ui"
import type { PersonId } from "@vc/kit"
import { useState } from "react"
import { Icon } from "../Icon.tsx"
import { spine } from "../routes.ts"
import { attempt } from "../run.ts"
import { finishWorkspaceTour } from "../session.vibe"
import type { AppRuntime } from "./watches.ts"

const guides = {
  chat: "Describe your idea or attach a sketch. Send a message to steer the work.",
  prd: "Edit the proposed requirements before approving them.",
  design: "Try the preview or share it for feedback.",
  build: "Review checks and choose Merge for release to update main.",
  ship: "Choose where to publish the checked version and approve it.",
}

export function WorkspaceTourOverview() {
  return (
    <>
      <ol aria-label="Project stages" className="flex flex-col gap-3">
        {spine.map(([place, title, icon]) => (
          <li key={place} className="flex items-start gap-3 text-sm">
            <span className="mt-0.5 text-muted-foreground"><Icon name={icon} /></span>
            <div><strong className="font-medium">{title}</strong> <span className="text-muted-foreground">{guides[place]}</span></div>
          </li>
        ))}
      </ol>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Connect a computer or revisit a version</summary>
        <p className="mt-2 text-muted-foreground">In Chat, choose Connect computer. Run the pairing command in your terminal and enter the code in Chat.</p>
        <p className="mt-2 text-muted-foreground">Open the project menu and choose Version History to review or export earlier work. Project Settings is in the same menu.</p>
      </details>
    </>
  )
}

export default function WorkspaceTour({ runtime, person, deferred }: { readonly runtime: AppRuntime; readonly person: PersonId; readonly deferred: boolean }) {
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
  if (dismissal === "saving" || deferred) return null
  return (
    <Dialog defaultOpen onOpenChange={(open) => { if (!open) void finish() }}>
      <DialogContent data-story='spec/identity/index.md, "Story: Sign in and stay signed in"' closeLabel="Skip tour" className="gap-4 p-4 sm:p-6">
        <DialogTitle>Your workspace</DialogTitle>
        <DialogDescription>Start with a brief or open a team project. To get back to your projects, open the project menu and choose Workspace.</DialogDescription>
        <WorkspaceTourOverview />
        <DialogClose asChild><Button size="sm" className="self-end">Done</Button></DialogClose>
      </DialogContent>
    </Dialog>
  )
}
