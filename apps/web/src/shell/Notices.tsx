// spec/web/index.md, "Story: Find and manage my projects"
import { Alert, Button, Skeleton } from "@repo/ui"
import { Effect, Stream } from "effect"
import { advancedGate } from "../account.vibe"
import type { NotLoaded } from "../lists.vibe"
import { useLive } from "../live.ts"
import { navigate, useHere } from "../location.ts"
import type { AppRuntime } from "../runtime.vibe"

export function Redirect({ runtime, to, notice }: { readonly runtime: AppRuntime; readonly to: string; readonly notice?: string }) {
  useLive(runtime, `redirect${to}${notice ?? ""}`, () => Stream.fromEffect(Effect.sync(() => navigate(to, { replace: true, notice }))))
  return null
}

export function Notice() {
  const { notice } = useHere()
  return notice === undefined ? null : <Alert>{notice}</Alert>
}

const reasonOf = (why: NotLoaded | undefined, subject: string): string =>
  why?.kind === "Forbidden" ? `${subject} did not load because you are signed out here. Sign in again, then retry.` : `${subject} did not load. Check your connection and retry.`

export function LoadFailed({ why, retry, subject = "Your projects" }: { readonly why: NotLoaded | undefined; readonly retry: () => void; readonly subject?: string }) {
  return (
    <Alert variant="destructive">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grow">{reasonOf(why, subject)}</span>
        <Button size="sm" variant="outline" onClick={retry}>Retry</Button>
      </div>
    </Alert>
  )
}

const useAdvancedGate = (runtime: AppRuntime) => useLive(runtime, "advanced", () => advancedGate)

export function LearnAdvanced({ runtime }: { readonly runtime: AppRuntime }) {
  useAdvancedGate(runtime)
  return null
}

export function AdvancedFailed({ runtime }: { readonly runtime: AppRuntime }) {
  const gate = useAdvancedGate(runtime)
  return gate.kind === "failed" ? <LoadFailed why={gate.error} retry={gate.retry} subject="Advanced mode" /> : null
}

export function AdvancedUnread({ runtime }: { readonly runtime: AppRuntime }) {
  const gate = useAdvancedGate(runtime)
  return gate.kind === "failed" ? <div className="flex-1 p-4"><LoadFailed why={gate.error} retry={gate.retry} subject="Advanced mode" /></div> : <Skeleton className="m-4 flex-1 rounded-xl" />
}
