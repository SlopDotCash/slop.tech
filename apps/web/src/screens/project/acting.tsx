// spec/web/index.md, "One change at a time: a change starts only on the project shown, while no other waits, and its answer ends the wait"; spec/design/index.md, "Story: Undo, redo and restore"
import { Button, type ToastInput, type useToast } from "@repo/ui"
import type { OrgId, ProjectId, Transport } from "@vc/kit"
import type { Effect } from "effect"
import type { Machine } from "../../../gen/web.effect.vibe"
import { lastShown, redo, type Shown, undo } from "../../design.vibe"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../runtime.vibe"
import type { Refused } from "../../transport.vibe"
import { undoneSaid } from "./words.ts"

export type Toast = ReturnType<typeof useToast>["toast"]

export interface Place {
  readonly runtime: AppRuntime
  readonly toast: Toast
  readonly org: OrgId
  readonly project: ProjectId
}

type Change = Effect.Effect<Shown, Refused, Transport | Machine>

export async function acted(place: Place, program: Change, said?: (after: Shown) => string | undefined, undoable = true): Promise<Shown | undefined> {
  const outcome = await attempt(place.runtime, program)
  if (outcome.kind === "failed") {
    place.toast({ id: "design", title: outcome.error?.reason ?? "Nothing changed. Try again.", variant: "danger" })
    return undefined
  }
  const title = said?.(outcome.value)
  if (title !== undefined) place.toast(toastOf(place, title, undoable))
  return outcome.value
}

function toastOf(place: Place, title: string, undoable: boolean): ToastInput {
  if (!undoable) return { id: "design", title }
  return { id: "design", title, action: <Button size="sm" variant="ghost" onClick={() => void undoOrRedo(place, "undo")}>Undo</Button> }
}

export async function undoOrRedo(place: Place, kind: "undo" | "redo") {
  const before = lastShown(place.project)?.view
  const version = kind === "undo" ? before?.undo : before?.redo
  if (version === undefined) return
  await acted(place, kind === "undo" ? undo(place.org, place.project) : redo(place.org, place.project), () => undoneSaid(kind, version), false)
}
