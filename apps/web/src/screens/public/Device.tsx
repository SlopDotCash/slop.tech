// spec/handoff/index.md, "Sign-in from a terminal shows a device code, and only the person confirms it"; spec/handoff/index.md, "Story: Connect the agent I already use"
import { Alert, Button, Card, Input, Label, Skeleton } from "@repo/ui"
import { Stream } from "effect"
import { useReducer, useState } from "react"
import { useLive } from "../../live.ts"
import { navigate, trackVisit } from "../../location.ts"
import { attempt } from "../../run.ts"
import { hostedGeneration } from "./catalog.ts"
import { askOf, respondToDevice, type Viewer } from "../../session.vibe"
import type { AppRuntime } from "../../shell/watches.ts"
import { deviceCode, deviceReturn, safeBack } from "./code.ts"
import type { DeviceDecision, DeviceRequest } from "./device.vibe"
import { Doors } from "./SignIn.tsx"

const wrong = "That code is wrong or expired. Run the command again."
const frame = "mx-auto flex max-w-md flex-col gap-8 pt-2 sm:pt-12"
const codeText = "text-center font-mono text-3xl font-medium tracking-wide"

interface DeviceProps {
  readonly runtime: AppRuntime
  readonly viewer: Viewer | undefined
  readonly code: string
  readonly back: string | null
}

type Decision =
  | { readonly kind: "review" }
  | { readonly kind: "submitting"; readonly choice: DeviceDecision }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "approved" | "denied" }

function Decide({ runtime, viewer, request, back, retry }: DeviceProps & {
  readonly viewer: Viewer
  readonly request: DeviceRequest
  readonly retry: () => void
}) {
  const [decision, setDecision] = useState<Decision>({ kind: "review" })
  const choose = async (choice: DeviceDecision) => {
    const stillHere = trackVisit()
    setDecision({ kind: "submitting", choice })
    const result = await attempt(runtime, respondToDevice(request, choice))
    if (result.kind === "failed") {
      setDecision({ kind: "failed", message: result.error?.reason ?? "Could not confirm your decision." })
      return
    }
    const leave = safeBack(back)
    if (leave && stillHere()) return navigate(leave, { replace: true })
    setDecision({ kind: choice === "approve" ? "approved" : "denied" })
  }
  if (decision.kind === "approved") return <p role="status">Approved. Return to your terminal.</p>
  if (decision.kind === "denied") return <p role="status">Sign-in denied. You can close this page.</p>
  if (decision.kind === "failed") {
    return (
      <>
        <Alert variant="destructive">{decision.message}</Alert>
        <Button onClick={retry}>Check again</Button>
      </>
    )
  }
  const submitting = decision.kind === "submitting" ? decision.choice : undefined
  return (
    <Card className="flex flex-col gap-5 p-6">
      <p className="break-words"><strong><bdi>{request.clientName ?? request.clientId}</bdi></strong> wants to use Slop tools as <strong>{viewer.email}</strong>.</p>
      {request.clientName ? <p className="break-all text-sm text-muted-foreground">Client ID <code>{request.clientId}</code></p> : null}
      <p className="text-sm">Requested permissions <code>{request.scopes.join(", ")}</code></p>
      {request.scopes.includes("offline_access") ? <p className="text-sm">This app can keep access after you close this page.</p> : null}
      <div className={codeText}>{request.code}</div>
      <p>Only approve if you started this request and the code matches your terminal.</p>
      <p className="text-sm">{hostedGeneration}</p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={submitting !== undefined} loading={submitting === "deny"} onClick={() => void choose("deny")}>Deny</Button>
        <Button disabled={submitting !== undefined} loading={submitting === "approve"} onClick={() => void choose("approve")}>Approve</Button>
      </div>
    </Card>
  )
}

function DeviceLookup(props: DeviceProps & { readonly retry: () => void }) {
  const { runtime, viewer, code, back, retry } = props
  const ask = useLive(runtime, `device/${viewer?.id ?? "anonymous"}/${code}`, () => Stream.fromEffect(askOf(code)))
  if (ask.kind === "waiting") return <Skeleton className="h-40" />
  if (ask.kind === "failed") {
    return (
      <>
        <Alert variant="destructive">{ask.error?.reason ?? "Could not check the device code."}</Alert>
        <Button onClick={retry}>Try again</Button>
      </>
    )
  }
  if (viewer && ask.value.kind === "review" && ask.value.person === viewer.id) {
    return <Decide {...props} viewer={viewer} request={ask.value} />
  }
  if (!viewer && ask.value.kind === "signIn") {
    return (
      <>
        <Card className="flex flex-col gap-4 p-6">
          <div className={codeText}>{code}</div>
          <p>Sign in to review the request from your terminal.</p>
        </Card>
        <Doors runtime={runtime} mode="in" passkey returnTo={deviceReturn(code, back)} onEntered={() => undefined} />
      </>
    )
  }
  return <CodeForm back={back} previous={code} />
}

export function Device(props: DeviceProps) {
  const [attempt, retry] = useReducer((previous: number) => previous + 1, 0)
  return (
    <div className={frame}>
      <h1 className="text-2xl font-semibold tracking-tight">Confirm sign-in</h1>
      <DeviceLookup key={attempt} {...props} retry={retry} />
    </div>
  )
}

interface CodeFields {
  readonly back: string | null
  readonly rejected?: boolean
}

export function EnterCode(props: CodeFields) {
  return (
    <div className={frame}>
      <h1 className="text-2xl font-semibold tracking-tight">Enter the code</h1>
      <CodeForm {...props} />
    </div>
  )
}

function CodeForm({ back, previous, rejected = previous !== undefined }: CodeFields & { readonly previous?: string }) {
  const [typed, setTyped] = useState("")
  const [note, setNote] = useState(rejected)
  return (
    <Card asChild className="flex flex-col gap-4 p-6">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          const code = deviceCode(typed)
          if (!code || code === previous) return setNote(true)
          navigate(deviceReturn(code, back))
        }}
      >
        <Label htmlFor="device-code">The code your terminal shows</Label>
        <Input
          id="device-code"
          value={typed}
          onChange={(event) => { setTyped(event.target.value); setNote(false) }}
          placeholder="XXXX-XXXX"
          maxLength={9}
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={note || undefined}
          aria-describedby={note ? "device-note" : undefined}
          className="font-mono"
        />
        {note ? <span id="device-note" role="alert" className="text-sm text-destructive">{wrong}</span> : null}
        <Button type="submit" className="self-end">Continue</Button>
      </form>
    </Card>
  )
}
