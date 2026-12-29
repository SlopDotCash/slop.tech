// spec/approvals/index.md, "Story: Step up for anything risky"; spec/approvals/index.md, "Story: Answer from anywhere"
import { Alert, Badge, Button, Card, CardTitle, EmptyState } from "@repo/ui"
import { type AskId, cellName, ids, type IdemKey, type InstanceKey, type OrgId } from "@vc/kit"
import { Schema, Stream } from "effect"
import { useState } from "react"
import { Link } from "../../Link.tsx"
import { refreshLive, useLive } from "../../live.ts"
import { points, usd } from "../../money.ts"
import { attempt } from "../../run.ts"
import { hasPasskey, registerPasskey, verifyStepUp, type Viewer } from "../../session.vibe"
import { type AppRuntime, refreshFrame, useFrame } from "../../shell/watches.ts"
import { to, workspaceLabel } from "../../shell/where.ts"
import { launchTool } from "../../transport.vibe"
import { releaseAsk } from "../ship/release.vibe"

const changes = {
  ProductionDeploy: "Production deployment",
  CapRaise: "Spending cap increase",
  Deletion: "Deletion",
  DatabaseRestore: "Database restore",
  EditSecrets: "Secret change",
  Routine: "Routine work",
} as const

const Decision = Schema.Struct({
  kind: Schema.Literal("Approval"),
  change: Schema.Literals(["ProductionDeploy", "CapRaise", "Deletion", "DatabaseRestore", "EditSecrets", "Routine"]),
  cents: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  status: Schema.Literals(["Pending", "Approved", "Refused", "Expired"]),
  raisedBy: Schema.Literals(["Person", "Agent"]),
  bySelf: Schema.Literal(false),
})
const isDecision = Schema.is(Decision)
const Request = Schema.Struct({ org: Schema.String, key: Schema.String, requiresPasskey: Schema.Boolean, state: Decision })
const isRequest = Schema.is(Request)
const messages = { Approved: "Approved. You can close this page.", Refused: "Already declined", Expired: "This ask has expired" } as const

type Scope = { readonly runtime: AppRuntime; readonly viewer: Viewer }
type Target = { readonly org: OrgId; readonly key: AskId }
type Verification = { readonly kind: "enroll" | "assert"; readonly ask: AskId; readonly idem: IdemKey }

function AskBody({ runtime, viewer, target, view, name, checking, check }: Scope & {
  readonly target: Target
  readonly view: typeof Request.Type
  readonly name: string
  readonly checking: boolean
  readonly check: () => void
}) {
  const { change, cents, raisedBy } = view.state
  const [state, setState] = useState(view.state.status)
  const [step, setStep] = useState<Verification>()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string>()
  const decide = async (approve: boolean, button: HTMLButtonElement) => {
    const risky = approve && view.requiresPasskey
    const verification = risky ? step : undefined
    if (verification?.kind === "enroll") {
      const result = await attempt(runtime, registerPasskey(viewer.id))
      if (result.kind === "ok") setStep({ ...verification, kind: "assert" })
      else setNote("Could not add a passkey.")
      return
    }
    if (verification) {
      const verified = await attempt(runtime, verifyStepUp({ ask: verification.ask, person: viewer.id }))
      if (verified.kind === "failed") return setNote("The passkey was not verified. Try again.")
    }
    if (!button.isConnected) return
    const action = { ...target, change, cents }
    const idem = verification?.idem ?? ids.make("IdemKey")
    const result = await attempt(runtime, launchTool(
      viewer.id,
      risky ? "approvals_presentPasskey" : approve ? "approvals_approve" : "approvals_refuse",
      risky ? { ...action, approve: true } : action, idem,
      verification ? { kind: "approved", ask: verification.ask } : { kind: "inline" },
    ))
    if (result.kind === "ok") {
      const reply = result.value
      if (risky && !verification && reply.kind === "refused" && reply.why.kind === "NeedsBrowser" && typeof reply.why.url === "string") {
        const ask = releaseAsk(reply.why.url)
        const cell = cellName({ kind: "org", org: target.org })
        if (ask && reply.why.url === `/approve/${ask}?${new URLSearchParams({ cell })}`) {
          const held = await attempt(runtime, hasPasskey(viewer.id))
          if (held.kind === "ok") return setStep({ kind: held.value ? "assert" : "enroll", ask, idem })
        }
      }
      if ((!risky || verification) && reply.kind === "done" && reply.seq > 0 && isDecision(reply.after) &&
          reply.after.change === change && reply.after.cents === cents && reply.after.raisedBy === raisedBy &&
          reply.after.status === (approve ? "Approved" : "Refused")) return setState(reply.after.status)
    }
    setStep(undefined)
    setNote("This request is still pending. Review it before trying again.")
    if (button.isConnected) check()
  }
  const submit = async (approve: boolean, button: HTMLButtonElement) => {
    if (busy || checking || state !== "Pending") return
    setBusy(true)
    setNote(undefined)
    await decide(approve, button)
    setBusy(false)
  }
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-5">
      <h1 className="text-xl font-semibold tracking-tight">{changes[change]}</h1>
      <Card className="gap-3 p-4">
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Workspace</dt><dd className="break-words font-medium">{name}</dd>
          <dt className="text-muted-foreground">Requested by</dt><dd>{raisedBy === "Agent" ? "An agent" : "A workspace member"}</dd>
          <dt className="text-muted-foreground">{change === "CapRaise" ? "Increase by" : "Amount"}</dt><dd>{change === "CapRaise" ? points(cents) : usd(cents)}</dd>
        </dl>
        {view.requiresPasskey ? <Badge variant="danger" dot className="w-fit">Hard to undo</Badge> : null}
        <p className="text-sm text-muted-foreground">Your decision records consent. The requested change is a separate step.</p>
      </Card>
      {checking && state === "Pending" ? <Alert>Checking the decision</Alert> : state === "Pending" ? (
        <div className="flex flex-col gap-2">
          {note ? <Alert variant="destructive">{note}</Alert> : null}
          <Button size="lg" disabled={busy} loading={busy} onClick={(e) => void submit(true, e.currentTarget)}>
            {step?.kind === "enroll" ? "Add a passkey" : step ? "Approve with passkey" : view.requiresPasskey ? "Continue to approval" : "Approve"}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={(e) => void submit(false, e.currentTarget)}>Decline</Button>
        </div>
      ) : <Alert variant={state === "Approved" ? "ok" : "warn"}>{messages[state]}</Alert>}
      <Link to={to.org(target.org)}>Back to {name}</Link>
    </div>
  )
}

function Unavailable() {
  return (
    <Card className="mx-auto max-w-md gap-2">
      <h1 className="sr-only">Approve</h1>
      <CardTitle>Nothing to approve</CardTitle>
      <p className="text-sm text-muted-foreground">Open the request from your workspace. For your own actions, return to the screen where you started.</p>
    </Card>
  )
}

function RequestPage({ target, name, ...scope }: Scope & { readonly target: Target; readonly name: string }) {
  const key = `approve/${scope.viewer.id}/${target.org}/${target.key}`
  const loaded = useLive(scope.runtime, key, () => Stream.fromEffect(launchTool(scope.viewer.id, "approvals_readPending", target)))
  const check = () => refreshLive(scope.runtime, key)
  const watch = {
    schema: Decision, cell: { kind: "org", org: target.org }, area: "approvals", key: target.key as unknown as InstanceKey,
  } as const
  const live = useFrame(scope.runtime, watch, "missing")
  if (live.kind === "failed" && live.trouble === "missing") return <Unavailable />
  if (loaded.kind === "waiting" || live.kind === "waiting") return <EmptyState title="Opening the approval" />
  if (loaded.kind === "value" && loaded.value.kind === "refused" && loaded.value.why.kind === "NotPermitted") return <Unavailable />
  if (loaded.kind === "failed" || live.kind === "failed" || loaded.value.kind !== "done") {
    return <EmptyState title="Could not check the request">
      <Button disabled={loaded.kind === "value" && loaded.refreshing} onClick={() => {
        if (live.kind === "failed") refreshFrame(scope.runtime, watch)
        check()
      }}>Check again</Button>
      <Link to={to.org(target.org)}>Back to {name}</Link>
    </EmptyState>
  }
  const view = loaded.value.value
  const current = live.value
  if (!isRequest(view) || view.org !== target.org || view.key !== target.key || view.state.change !== current.change ||
      view.state.cents !== current.cents || view.state.raisedBy !== current.raisedBy) return <Unavailable />
  const state = current.status === "Pending" || view.state.status === "Expired" ? view.state : current
  return <AskBody key={state.status} {...scope} target={target} view={{ ...view, state }} name={name} checking={!!loaded.refreshing} check={check} />
}

export function ApproveScreen({ runtime, viewer, target }: Scope & { readonly target: Target | undefined }) {
  const workspace = viewer.orgs.find(({ id }) => id === target?.org)
  if (!target || !workspace) return <Unavailable />
  return <RequestPage runtime={runtime} viewer={viewer} target={target} name={workspaceLabel(viewer, workspace)} />
}
