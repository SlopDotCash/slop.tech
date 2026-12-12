// spec/web/index.md, "One change at a time: a change starts only on the project shown, while no other waits, and its answer ends the wait"; spec/web/index.md, "Nothing is sent until Send, and only one send at a time waits for the server to take it"; spec/design/index.md, "Story: Undo, redo and restore"
import { Button, type ToastInput, type useToast } from "@repo/ui"
import type { OrgId, ProjectId, Transport } from "@vc/kit"
import type { Effect } from "effect"
import type { Machine } from "../../../gen/web.effect.vibe"
import type { ChatViews } from "../../chat.vibe"
import { type DesignViews, type HistoryHead, type Shown, takeBack } from "../../design.vibe"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../runtime.vibe"
import type { Refused } from "../../transport.vibe"
import { type Namer, undoneSaid } from "./words.ts"

export type Toast = ReturnType<typeof useToast>["toast"]

export interface Place {
  readonly runtime: AppRuntime
  readonly toast: Toast
  readonly nameOf: Namer
  readonly org: OrgId
  readonly project: ProjectId
}

type Change<A> = Effect.Effect<A, Refused, Transport | Machine | DesignViews>

export async function acted<A extends Shown>(place: Place, program: Change<A>, said?: (after: A) => string | undefined, undoable = true): Promise<A | undefined> {
  const outcome = await attempt(place.runtime, program)
  if (outcome.kind === "failed") {
    place.toast({ id: "design", title: outcome.error?.reason ?? "Nothing changed. Try again.", variant: "danger" })
    return undefined
  }
  const title = said?.(outcome.value)
  if (title !== undefined) place.toast(toastOf(place, title, undoable, outcome.value.view))
  return outcome.value
}

export async function sent(place: Place, program: Effect.Effect<unknown, Refused, Transport | Machine | ChatViews>) {
  const outcome = await attempt(place.runtime, program)
  if (outcome.kind === "failed") place.toast({ id: "chat", title: outcome.error?.reason ?? "Nothing was sent. Try again.", variant: "danger" })
}

function toastOf(place: Place, title: string, undoable: boolean, { version, versions }: HistoryHead): ToastInput {
  if (!undoable) return { id: "design", title }
  return { id: "design", title, action: <Button size="sm" variant="ghost" onClick={() => void undoOrRedo(place, "undo", { version, versions })}>Undo</Button> }
}

export async function undoOrRedo(place: Place, kind: "undo" | "redo", expected: HistoryHead | undefined) {
  if (expected === undefined) return
  const outcome = await attempt(place.runtime, takeBack(place.org, place.project, kind, expected))
  if (outcome.kind === "failed") place.toast({ id: "design", title: outcome.error?.reason ?? "Nothing changed. Try again.", variant: "danger" })
  else if (outcome.value !== undefined) place.toast({ id: "design", title: undoneSaid(kind, outcome.value.version, place.nameOf) })
}
