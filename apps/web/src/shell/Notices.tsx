// spec/web/index.md, "Story: Find and manage my projects"
import { Alert, Button, useToast } from "@repo/ui"
import { Effect, Stream } from "effect"
import type { NotLoaded } from "../lists.vibe"
import { useLive } from "../live.ts"
import { navigate } from "../location.ts"
import type { AppRuntime } from "../runtime.vibe"

export function Redirect({ runtime, to, notice }: { readonly runtime: AppRuntime; readonly to: string; readonly notice?: string }) {
  const { toast } = useToast()
  useLive(runtime, `redirect${to}${notice ?? ""}`, () =>
    Stream.fromEffect(Effect.sync(() => {
      navigate(to, { replace: true })
      if (notice) toast({ title: notice, variant: "info" })
    })))
  return null
}

const reasonOf = (why: NotLoaded | undefined): string =>
  why?.kind === "Forbidden" ? "Your projects did not load because you are signed out here. Sign in again, then retry." : "Your projects did not load. Check your connection and retry."

export function LoadFailed({ why, retry }: { readonly why: NotLoaded | undefined; readonly retry: () => void }) {
  return (
    <Alert variant="destructive">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grow">{reasonOf(why)}</span>
        <Button size="sm" variant="outline" onClick={retry}>Retry</Button>
      </div>
    </Alert>
  )
}
