// spec/projects/index.md, "Story: Keep my work mine"; spec/identity/index.md, "Story: Close the organization"; spec/approvals/index.md, "Story: Step up for anything risky"
import { Alert, Button, CardFooter, Dialog, DialogClose, DialogContent, DialogTitle, Input, Label, useToast } from "@repo/ui"
import { type AskId, cellName, ids, type IdemKey, type ProjectId } from "@vc/kit"
import { Schema } from "effect"
import { useId, useState } from "react"
import { firstOpenWorkspace } from "../../frames.vibe"
import { forgetSeededProject } from "../../lists.vibe"
import { navigate, readWorkspace, trackVisit } from "../../location.ts"
import { href } from "../../routes.ts"
import { attempt } from "../../run.ts"
import { hasPasskey, refreshViewer, registerPasskey, signOut, verifyStepUp } from "../../session.vibe"
import { to, workspaceName, type Where } from "../../shell/where.ts"
import { launchTool } from "../../transport.vibe"
import { releaseAsk } from "../ship/release.vibe"

const deleted = Schema.is(Schema.Struct({ phase: Schema.Literal("Deleted") }))

type Removal =
  | { readonly kind: "confirm"; readonly idem: IdemKey }
  | { readonly kind: "enroll" | "assert"; readonly idem: IdemKey; readonly ask: AskId }

export function RemoveWithPasskey({ where, name, active, target }: {
  readonly where: Where
  readonly name: string
  readonly active: boolean
  readonly target: { readonly kind: "org" } | { readonly kind: "project"; readonly project: ProjectId }
}) {
  const { org } = where
  const close = target.kind === "org"
  const input = close ? { org } : { org, project: target.project }
  const { toast } = useToast()
  const [step, setStep] = useState<Removal>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const nameId = useId()
  const [confirmation, setConfirmation] = useState("")
  const confirmed = !close || (name.length > 0 && confirmation === name)

  const afterClosure = async (stillHere: () => boolean) => {
    if (!stillHere()) return
    const go = (path: string) => {
      if (stillHere()) navigate(path, { replace: true })
    }
    const refreshed = await readWorkspace(where.runtime, refreshViewer(), where.viewer.id)
    if (refreshed.kind === "left") return
    if (refreshed.kind === "failed") return go(href("/account/closed"))
    const viewer = refreshed.value
    if (!viewer) return go("/signin?mode=in")
    if (viewer.id !== where.viewer.id || !stillHere()) return
    const others = viewer.orgs.map(({ id }) => id).filter((id) => id !== org)
    const next = await readWorkspace(where.runtime, firstOpenWorkspace(viewer.id, others, "open"), viewer.id)
    if (next.kind === "left" || !stillHere()) return
    if (next.kind === "failed" || next.value.kind === "unavailable") return go(href("/account/closed"))
    if (next.value.kind === "open") return go(to.org(next.value.org))
    const left = await attempt(where.runtime, signOut(viewer.id))
    go(left.kind === "ok" ? "/signin?mode=in" : href("/account/closed"))
  }

  const submit = async (action: Removal) => {
    const stillHere = trackVisit()
    if (action.kind === "enroll") {
      const result = await attempt(where.runtime, registerPasskey(where.viewer.id))
      if (result.kind === "ok") setStep({ ...action, kind: "assert" })
      else setError(result.error?.reason ?? "Could not add the passkey.")
      return
    }
    if (action.kind === "assert") {
      const verified = await attempt(where.runtime, verifyStepUp({ ask: action.ask, person: where.viewer.id }))
      if (verified.kind === "failed") {
        setError(verified.error?.reason ?? "Passkey verification failed.")
        return
      }
    }
    const result = await attempt(where.runtime, launchTool(where.viewer.id, close ? "identity_closeOrganization" : "projects_remove", input, action.idem,
      action.kind === "assert" ? { kind: "approved", ask: action.ask } : { kind: "inline" }))
    if (result.kind === "ok") {
      const reply = result.value
      if (action.kind === "assert" && reply.kind === "done" && deleted(reply.value)) {
        if (close) return afterClosure(stillHere)
        forgetSeededProject(where.viewer.id, where.org, target.project)
        if (!stillHere()) return
        navigate(to.org(where.org), { replace: true })
        toast({ title: `Moved ${name} to Deleted`, variant: "success" })
        return
      }
      if (reply.kind === "refused" && reply.why.kind === "NeedsBrowser" && typeof reply.why.url === "string") {
        const ask = releaseAsk(reply.why.url)
        const cell = cellName({ ...target, org })
        if (ask && reply.why.url === `/approve/${ask}?${new URLSearchParams({ cell }).toString()}`) {
          const held = await attempt(where.runtime, hasPasskey(where.viewer.id))
          if (held.kind === "ok") {
            setStep({ kind: held.value ? "assert" : "enroll", idem: action.idem, ask })
            return
          }
        }
      }
    }
    setError(close ? "Could not confirm closure. Check your organization before trying again." : "Could not confirm deletion. Check Projects before trying again.")
  }

  const confirm = async () => {
    if (!step || !active || busy || !confirmed) return
    setError(undefined)
    setBusy(true)
    await submit(step)
    setBusy(false)
  }

  return (
    <>
      <div>
        <Button variant="destructive" disabled={!active || busy} onClick={() => {
          setError(undefined)
          setConfirmation("")
          setStep({ kind: "confirm", idem: ids.make("IdemKey") })
        }}>{close ? "Close organization" : "Delete project"}</Button>
      </div>
      <Dialog open={step !== undefined} onOpenChange={(open) => { if (!open && !busy) setStep(undefined) }}>
        <DialogContent>
          <DialogTitle>{close ? "Close" : "Delete"} {close ? workspaceName(where) : name}?</DialogTitle>
          <p className="text-sm text-muted-foreground">
            {close ? "Builds and production stop immediately. You can restore the organization and its projects for 30 days."
              : "Production stops and open threads close without merging. Monthly fees stop. An Owner or Admin can restore the project within 30 days."}
          </p>
          {close && step?.kind === "confirm" ? (
            <div className="flex flex-col gap-2">
              <Label htmlFor={nameId}>Type {name} to confirm</Label>
              <Input id={nameId} autoComplete="off" spellCheck={false} disabled={busy} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
            </div>
          ) : null}
          {step?.kind === "enroll" ? <p>Add a passkey first. You’ll use it in the next step to confirm this action.</p> : null}
          {error ? <Alert variant="warn">{error}</Alert> : null}
          <CardFooter>
            <DialogClose asChild><Button variant="ghost" disabled={busy}>Cancel</Button></DialogClose>
            <Button variant="destructive" disabled={!active || busy || !confirmed} onClick={() => void confirm()}>
              {step?.kind === "enroll" ? "Add a passkey" : step?.kind !== "assert" ? "Continue to passkey" : close ? "Close with passkey" : "Delete with passkey"}
            </Button>
          </CardFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
