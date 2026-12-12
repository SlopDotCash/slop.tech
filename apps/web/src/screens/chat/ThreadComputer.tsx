// spec/handoff/index.md, "Sign-in from a terminal shows a device code, and only the person confirms it"
import {
  Alert, Button, Dialog, DialogContent, DialogDescription, DialogTitle, DropdownMenu, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuTrigger, Input, Label, Spinner,
} from "@repo/ui"
import type { OrgId, ProjectId, ThreadId } from "@vc/kit"
import { Schema, Stream } from "effect"
import { useReducer, useState } from "react"
import { Icon } from "../../Icon.tsx"
import { useLive } from "../../live.ts"
import { replyFailureMessage, toolErrorMessage } from "../../projects.ts"
import { attempt } from "../../run.ts"
import type { Where } from "../../shell/where.ts"
import { callTool } from "../../transport.vibe"
import { trustedAgentOrigin } from "../public/agentLinks.ts"
import { browserOrigin } from "../public/code.ts"
import { Command } from "../public/ConnectAgent.tsx"

interface ThreadTarget {
  readonly org: OrgId
  readonly project: ProjectId
  readonly thread: ThreadId
}

interface PairingProps {
  readonly where: Where
  readonly target: ThreadTarget
  readonly canPair: boolean
}

const Pairing = Schema.Struct({
  status: Schema.Literals(["pending", "paired"]),
  computerId: Schema.NonEmptyString,
  name: Schema.NonEmptyString,
  disconnected: Schema.optional(Schema.Boolean),
  agent: Schema.optional(Schema.Struct({ name: Schema.NonEmptyString, clientId: Schema.NonEmptyString })),
})
const isHandoff = Schema.is(Schema.Struct({
  org: Schema.String, project: Schema.String, thread: Schema.String, key: Schema.Literal(""),
  state: Schema.Struct({ access: Schema.Literals(["SignedOut", "CodeShown", "SignedIn"]) }),
  pairing: Schema.optional(Pairing),
  replaceable: Schema.optional(Schema.Boolean),
}))

type Change =
  | { readonly kind: "remove" | "saving" }
  | { readonly kind: "failed"; readonly reason: string }
  | { readonly kind: "checking"; readonly computerId: string; readonly paired: boolean }

function PairingControls({ where, target, canPair }: PairingProps) {
  const [revision, refresh] = useReducer((value: boolean) => !value, false)
  const [code, setCode] = useState("")
  const [change, setChange] = useState<Change>()
  const { org, project, thread } = target
  const live = useLive(where.runtime, `computer/${where.viewer.id}/${org}/${project}/${thread}/${revision}`,
    () => Stream.fromEffect(callTool("handoff_readHandoff", target)))
  if (live.kind === "waiting") return <Spinner aria-label="Checking this thread’s computer" />
  const reply = live.kind === "value" ? live.value : undefined
  const value = reply?.kind === "done" ? reply.value : undefined
  const saving = change?.kind === "saving"
  const reload = <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => {
    setCode("")
    setChange(undefined)
    refresh()
  }}>Refresh</Button>
  if (!isHandoff(value) || value.org !== org || value.project !== project || value.thread !== thread ||
    (value.pairing && (value.state.access !== (value.pairing.status === "pending" ? "CodeShown" : "SignedIn") ||
      (!value.pairing.disconnected && !value.pairing.agent)))) {
    const error = reply?.kind === "refused" ? reply.why : live.kind === "failed" ? live.error : undefined
    return <><Alert variant="warn">{toolErrorMessage(error, "Could not check this thread’s computer.")}</Alert>{reload}</>
  }

  const pairing = value.pairing
  const occupied = value.state.access !== "SignedOut" && !value.replaceable
  const valid = /^[a-f0-9]{5}-?[a-f0-9]{5}$/i.test(code.trim())
  const submit = async (computer: typeof Pairing.Type) => {
    const { computerId } = computer
    const paired = computer.status === "pending"
    if (saving || (paired ? !canPair || !valid || computer.disconnected : change?.kind !== "remove")) return
    setChange({ kind: "saving" })
    setCode("")
    const action = paired
      ? callTool("handoff_confirmCode", { ...target, computerId, code: code.trim().replace("-", "").toUpperCase() })
      : callTool("handoff_forgetComputer", { ...target, computerId })
    const result = await attempt(where.runtime, action)
    const receipt = result.kind === "ok" && result.value.kind === "done" ? result.value.value : undefined
    const confirmed = paired
      ? Schema.is(Schema.Struct({ paired: Schema.Literal(true), computerId: Schema.Literal(computerId) }))(receipt)
      : Schema.is(Schema.Struct({ forgotten: Schema.Literal(true), computerId: Schema.Literal(computerId) }))(receipt)
    setChange(confirmed ? { kind: "checking", computerId, paired }
      : { kind: "failed", reason: replyFailureMessage(result, "Could not confirm the change. Refresh and try again.") ?? "Could not verify the response." })
    refresh()
  }

  const origin = trustedAgentOrigin(browserOrigin())
  const removing = change?.kind === "remove"
  const pending = canPair && pairing?.status === "pending" && !pairing.disconnected
  const paired = pairing?.status === "paired" && !pairing.disconnected
  const verified = change?.kind === "checking" && (change.paired
    ? paired && change.computerId === pairing?.computerId : pairing === undefined)
  return (
    <>
      {change?.kind === "failed" ? <Alert variant="warn">{change.reason}</Alert> : null}
      {change?.kind === "checking" && !verified ? <Alert variant="warn">The pairing changed. Refresh to check again.</Alert> : null}
      {verified && !pairing ? <p role="status">Computer disconnected.</p> : null}
      {pairing ? (
        <div className="flex items-center gap-2 text-sm">
          <Icon name="desktop" className="size-4 shrink-0" />
          <strong className="min-w-0 wrap-anywhere">{pairing.name}</strong>
          {paired ? <span role="status">Paired</span> : null}
        </div>
      ) : !canPair ? null : occupied ? <p>Another computer is paired or awaiting approval on this thread.</p> : origin ? (
        <div className="flex min-w-0 flex-col gap-2 rounded-lg bg-muted p-3 text-sm">
          Run this with the Slop CLI, then refresh. Pairing shares no files.
          <Command text={`slop pair --org ${org} --project ${project} --thread ${thread} --url ${origin.includes("[") ? `'${origin}'` : origin}`} />
        </div>
      ) : <p>Open this thread on Slop to copy the terminal command.</p>}
      {!canPair && !paired ? <p>Pair a computer on an open thread in an active project.</p> : null}
      {pairing?.agent ? <p className="wrap-anywhere text-sm">Requested by <bdi>{pairing.agent.name}</bdi> <span className="text-muted-foreground">({pairing.agent.clientId})</span></p> : null}
      {pairing?.disconnected ? <Alert variant="warn">{pairing.status === "pending"
        ? "This authorization was removed. The request expires 15 minutes after creation."
        : "This authorization was removed. Disconnect the computer to clear its pairing."}</Alert> : null}
      {pending ? (
        <form className="flex flex-col gap-2" onSubmit={(event) => { event.preventDefault(); void submit(pairing) }}>
          <Label htmlFor="thread-pairing-code">Pairing code</Label>
          <Input id="thread-pairing-code" disabled={saving} placeholder="XXXXX-XXXXX" autoComplete="off" spellCheck={false}
            className="font-mono" value={code} onChange={(event) => setCode(event.target.value)} />
          <div className="flex justify-end gap-2">{reload}<Button size="sm" type="submit" disabled={saving || !valid}>Approve pairing</Button></div>
        </form>
      ) : (
        <>
          {removing ? <p className="text-sm">Disconnect this computer from this thread?</p> : null}
          <div className="flex flex-wrap justify-end gap-2">
            {removing ? <Button size="sm" variant="ghost" onClick={() => setChange(undefined)}>Cancel</Button> : reload}
            {pairing?.status === "paired" ? (
              <Button size="sm" disabled={saving} variant={removing ? "destructive" : "outline"}
                onClick={() => removing ? void submit(pairing) : setChange({ kind: "remove" })}>
                {removing ? "Confirm disconnect" : "Disconnect computer"}
              </Button>
            ) : null}
          </div>
        </>
      )}
    </>
  )
}

export function ThreadComputer({ where, target, title, canPair }: PairingProps & { readonly title: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon" variant="ghost" aria-label="Thread options" className="size-8"><span aria-hidden>•••</span></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setOpen(true)}><Icon name="desktop" className="size-4" />Connect computer</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>Connect computer</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {where.orgFrame?.name ?? target.org} / {where.project?.name ?? target.project} / {title}<br />
            {where.viewer.email}
          </DialogDescription>
          {open ? <PairingControls where={where} target={target} canPair={canPair} /> : null}
        </DialogContent>
      </Dialog>
    </>
  )
}
