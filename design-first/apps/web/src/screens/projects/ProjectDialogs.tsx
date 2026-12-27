// spec/web/index.md, "Story: Find and manage my projects"; spec/projects/index.md, "Story: Keep my work mine"
import { Alert, Button, Dialog, DialogClose, DialogContent, DialogTitle, Input, Label, useToast } from "@repo/ui"
import { type FormEvent, type ReactNode, useState } from "react"
import type { ProjectCard } from "../../lists.vibe"
import { deleteProject, renameProject, restoreProject } from "../../projects.vibe"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../runtime.vibe"

interface FormDialogProps {
  readonly title: string
  readonly open: boolean
  readonly busy: boolean
  readonly problem: string | undefined
  readonly submit: string
  readonly dismiss?: string
  readonly destructive?: boolean
  readonly onClose: () => void
  readonly onSubmit: () => void
  readonly children?: ReactNode
}

export function FormDialog({ title, open, busy, problem, submit, dismiss = "Cancel", destructive = false, onClose, onSubmit, children }: FormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            if (!busy) onSubmit()
          }}
        >
          {problem ? <Alert variant="destructive">{problem}</Alert> : null}
          {children}
          <div className="flex justify-end gap-2">
            <DialogClose asChild><Button type="button" variant="ghost">{dismiss}</Button></DialogClose>
            <Button type="submit" variant={destructive ? "destructive" : "primary"} loading={busy} disabled={busy}>{submit}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

interface CardProps {
  readonly runtime: AppRuntime
  readonly card: ProjectCard
  readonly onClose: () => void
}

export function RenameProject({ runtime, card, onClose }: CardProps) {
  const { toast } = useToast()
  const [name, setName] = useState(card.name)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const submit = async () => {
    const newName = name.trim()
    if (newName === "") return setProblem("Give it a name.")
    if (newName === card.name) return onClose()
    setBusy(true)
    const outcome = await attempt(runtime, renameProject(card.org, card.project, newName))
    setBusy(false)
    if (outcome.kind === "failed") return setProblem(outcome.error?.reason ?? "The name did not change. Try again.")
    onClose()
    toast({ title: `Renamed to ${newName}`, variant: "success" })
  }
  return (
    <FormDialog title={`Rename ${card.name}`} open busy={busy} problem={problem} submit="Rename" onClose={onClose} onSubmit={() => void submit()}>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="rename-name">Name</Label>
        <Input id="rename-name" value={name} readOnly={busy} onChange={(event) => { setName(event.target.value); setProblem(undefined) }} />
      </div>
    </FormDialog>
  )
}

export function RestoreButton({ runtime, card }: { readonly runtime: AppRuntime; readonly card: ProjectCard }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const restore = async () => {
    setBusy(true)
    const outcome = await attempt(runtime, restoreProject(card.org, card.project))
    setBusy(false)
    toast(outcome.kind === "failed"
      ? { title: outcome.error?.reason ?? `${card.name} was not restored. Try again.`, variant: "danger" }
      : { title: `${card.name} is back in My projects`, variant: "success" })
  }
  return <Button size="sm" variant="outline" loading={busy} disabled={busy} onClick={() => void restore()} aria-label={`Restore ${card.name}`}>Restore</Button>
}

export function DeleteProject({ runtime, card, onClose }: CardProps) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const submit = async () => {
    setBusy(true)
    const outcome = await attempt(runtime, deleteProject(card.org, card.project))
    setBusy(false)
    if (outcome.kind === "failed") return setProblem(outcome.error?.reason ?? "The project was not deleted. Try again.")
    onClose()
    toast({ title: `${card.name} is in Deleted`, variant: "success", action: <RestoreButton runtime={runtime} card={card} /> })
  }
  return (
    <FormDialog title={`Delete ${card.name}?`} open busy={busy} problem={problem} submit="Delete" destructive onClose={onClose} onSubmit={() => void submit()}>
      <p className="text-sm">Its links, its preview and its published app stop working straight away.</p>
      <p className="text-sm text-muted-foreground">You can bring it back from Deleted for 30 days. What your app's users saved is deleted with it after 30 days.</p>
    </FormDialog>
  )
}
