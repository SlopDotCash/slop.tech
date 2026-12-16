// spec/handoff/index.md, "Story: Connect the agent I already use"
import { Alert, Button, Card, Skeleton } from "@repo/ui"
import { Stream } from "effect"
import { useId, useState } from "react"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { attempt } from "../../run.ts"
import { hostedGeneration } from "./catalog.ts"
import { decideConsent, reviewConsent, type Viewer } from "../../session.vibe"
import type { AppRuntime } from "../../shell/watches.ts"
import type { ConsentRequest } from "./consentReturn.ts"
import { Doors } from "./SignIn.tsx"

type Decision = { readonly kind: "ready" } | { readonly kind: "submitting"; readonly accept: boolean } | { readonly kind: "failed"; readonly message: string }

function Review({ runtime, viewer, request }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly request: ConsentRequest }) {
  const [decision, setDecision] = useState<Decision>({ kind: "ready" })
  const choose = async (accept: boolean) => {
    setDecision({ kind: "submitting", accept })
    const result = await attempt(runtime, decideConsent(request, accept))
    if (result.kind === "failed") setDecision({ kind: "failed", message: result.error?.reason ?? "Could not confirm your choice." })
  }
  if (decision.kind === "failed") return <Alert variant="destructive">{decision.message}</Alert>
  const submitting = decision.kind === "submitting" ? decision.accept : undefined
  return (
    <Card className="flex flex-col gap-5 p-6">
      <p className="break-words"><strong><bdi>{request.clientName || request.clientId}</bdi></strong> wants to use Slop tools as <strong>{viewer.email}</strong>.</p>
      <dl className="grid gap-1 text-sm">
        <dt className="text-muted-foreground">Client ID</dt>
        <dd className="break-all font-mono"><bdi>{request.clientId}</bdi></dd>
        <dt className="mt-2 text-muted-foreground">Return address</dt>
        <dd className="break-all font-mono"><bdi>{new URL(request.callback).origin}</bdi></dd>
      </dl>
      <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
        <li>Read and change your projects within your permissions.</li>
        {request.scopes.includes("openid") ? <li>Identify your Slop account.</li> : null}
        {request.scopes.includes("profile") ? <li>Read your profile.</li> : null}
        {request.scopes.includes("email") ? <li>Read your email address.</li> : null}
        {request.scopes.includes("offline_access") ? <li>Keep access after you close this page.</li> : null}
      </ul>
      <p className="text-sm">Only approve if you started this request and trust the app. Anyone can choose an app name.</p>
      <p className="text-sm">{hostedGeneration}</p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={submitting !== undefined} loading={submitting === false} onClick={() => void choose(false)}>Deny</Button>
        <Button disabled={submitting !== undefined} loading={submitting === true} onClick={() => void choose(true)}>Approve</Button>
      </div>
    </Card>
  )
}

export function Consent({ runtime, viewer, query }: { readonly runtime: AppRuntime; readonly viewer?: Viewer; readonly query: URLSearchParams }) {
  const reviewId = useId()
  const result = useLive(runtime, reviewId, () => Stream.fromEffect(reviewConsent(query)))
  const request = result.kind === "value" ? result.value : undefined
  return (
    <div className="mx-auto flex max-w-md flex-col gap-6 pt-2 sm:pt-12">
      <h1 className="text-2xl font-semibold tracking-tight">Connect an agent</h1>
      {result.kind === "waiting" ? <Skeleton className="h-40" />
        : request?.kind === "signIn" ? (
          <>
            <p>Sign in to review the permissions your agent requested.</p>
            <Doors runtime={runtime} mode="in" passkey returnTo={request.returnTo} onEntered={() => navigate(request.returnTo, { replace: true })} />
          </>
        ) : request?.kind === "review" && viewer?.id === request.person ? <Review runtime={runtime} viewer={viewer} request={request} />
        : <Alert variant="destructive">{result.kind === "failed" && result.error?.reason || "Could not verify this request. Start again in your agent."}</Alert>}
    </div>
  )
}
