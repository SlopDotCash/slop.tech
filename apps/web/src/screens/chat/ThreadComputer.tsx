// spec/handoff/index.md, "Sign-in from a terminal shows a device code, and only the person confirms it"; spec/handoff/index.md, "Only the paired computer can offer edits for its owner to review"
import {
  Alert, Button, Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger, Input, Label, Skeleton,
} from "@repo/ui"
import { CheckpointSchema, checkpointId, ids, type OrgId, type ProjectId, type ThreadId } from "@vc/kit"
import { Schema, Stream } from "effect"
import { useReducer, useState } from "react"
import { Icon } from "../../Icon.tsx"
import { useLive } from "../../live.ts"
import { replyFailureMessage, toolErrorMessage } from "../../projects.ts"
import { attempt } from "../../run.ts"
import { workspaceName, type Where } from "../../shell/where.ts"
import { launchTool } from "../../transport.vibe"
import { trustedAgentOrigin } from "../public/agentLinks.ts"
import { browserOrigin } from "../public/code.ts"
import { Command } from "../public/ConnectAgent.tsx"
import { CheckpointFiles } from "./CheckpointFiles.tsx"

interface ThreadTarget {
  readonly org: OrgId
  readonly project: ProjectId
  readonly thread: ThreadId
}

interface PairingProps {
  readonly where: Where
  readonly target: ThreadTarget
  readonly canPair: boolean
  readonly automaticRelease: boolean
  readonly checkpointBase?: string
}

const Pairing = Schema.Struct({
  status: Schema.Literals(["pending", "paired"]),
  computerId: Schema.NonEmptyString,
  name: Schema.NonEmptyString,
  disconnected: Schema.optional(Schema.Boolean),
  agent: Schema.optional(Schema.Struct({ name: Schema.NonEmptyString, clientId: Schema.NonEmptyString })),
  checkpointVersion: Schema.optional(Schema.Number),
  checkpoint: Schema.optional(Schema.Unknown),
})
const idle = Schema.is(Schema.Struct({
  driver: Schema.Literal("Nobody"), turn: Schema.Literal(false), paused: Schema.Literal(false),
}))
const isHandoff = Schema.is(Schema.Struct({
  org: Schema.String, project: Schema.String, thread: Schema.String, key: Schema.Literal(""),
  state: Schema.Struct({ access: Schema.Literals(["SignedOut", "CodeShown", "SignedIn"]) }),
  pairing: Schema.optional(Pairing),
  replaceable: Schema.optional(Schema.Boolean),
}))

type Change =
  | { readonly kind: "remove" | "saving" | "queued" }
  | { readonly kind: "failed"; readonly reason: string }
  | { readonly kind: "checking"; readonly computerId: string; readonly paired: boolean }

function CheckpointReview({ pairing, thread, base, saving, apply }: {
  readonly pairing: typeof Pairing.Type
  readonly thread: ThreadId
  readonly base?: string
  readonly saving: boolean
  readonly apply: (id: string) => void
}) {
  const { checkpoint } = pairing
  const [agent, setAgent] = useState<"codex" | "claude" | "none">("codex")
  if (!base) return <p className="text-sm">Wait for a checked build, then send or clear any draft before reviewing local edits.</p>
  if (checkpoint === undefined) return (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg bg-muted p-3 text-sm">
      <div className="flex flex-wrap gap-2">
        {(["codex", "claude", "none"] as const).map((choice) => (
          <Button key={choice} size="sm" variant={choice === agent ? "primary" : "outline"} aria-pressed={choice === agent} onClick={() => setAgent(choice)}>
            {choice === "codex" ? "Codex" : choice === "claude" ? "Claude Code" : "Files only"}
          </Button>
        ))}
      </div>
      <p>Run in your project folder to open a separate copy of this thread.{agent !== "none" ? " Sign in with your provider and describe the change in your agent." : ""}</p>
      <Command text={`slop handoff --target local${agent === "none" ? "" : ` --agent ${agent}`}`} />
      Preview edits to tracked app views from the new folder.
      <Command text={'slop handoff --note "Describe the changes"'} />
      <p>Review the files, then repeat with <code>--confirm</code> and the code from the preview to send them. Refresh here to review.</p>
    </div>
  )
  if (!Schema.is(CheckpointSchema)(checkpoint) || checkpointId(pairing.computerId, checkpoint) !== checkpoint.id) {
    return <Alert variant="warn">Could not verify these changes. Send them again from the paired computer.</Alert>
  }
  if (checkpoint.baseSha !== base) return <Alert variant="warn">These changes are for an older revision. Start from the latest checked Build.</Alert>
  return <CheckpointFiles branch={`thread/${thread}`} revision={base} edits={checkpoint} saving={saving} apply={() => apply(checkpoint.id)} />
}

function PairingControls({ where, target, canPair, automaticRelease, checkpointBase }: PairingProps) {
  const [revision, refresh] = useReducer((value: boolean) => !value, false)
  const [code, setCode] = useState("")
  const [change, setChange] = useState<Change>()
  const { org, project, thread } = target
  const live = useLive(where.runtime, `computer/${where.viewer.id}/${org}/${project}/${thread}/${revision}`,
    () => Stream.fromEffect(launchTool(where.viewer.id, "handoff_readHandoff", target, ids.make("IdemKey"))))
  if (live.kind === "waiting") return <div role="status" aria-label="Checking this thread’s computer"><Skeleton className="h-32" /></div>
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
      ? launchTool(where.viewer.id, "handoff_confirmCode", { ...target, computerId, code: code.trim().replace("-", "").toUpperCase() }, ids.make("IdemKey"))
      : launchTool(where.viewer.id, "handoff_forgetComputer", { ...target, computerId }, ids.make("IdemKey"))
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
  const enableLocalEdits = async () => {
    if (saving || !paired || !canPair || !automaticRelease) return
    setChange({ kind: "saving" })
    const result = await attempt(where.runtime, launchTool(where.viewer.id, "chat_setAutoMerge",
      { ...target, allowed: false }, ids.make("IdemKey")))
    const cleared = Schema.is(Schema.Struct({ state: Schema.Struct({ autoMerge: Schema.Literal(false) }) }))
    const confirmed = result.kind === "ok" && result.value.kind === "done" && cleared(result.value.value)
    const fallback = "Could not enable local edits. Refresh and try again."
    setChange(confirmed ? undefined : { kind: "failed", reason: replyFailureMessage(result, fallback) ?? fallback })
  }
  const apply = async (id: string) => {
    if (saving || !paired || !canPair || !checkpointBase) return
    const { computerId } = pairing
    setChange({ kind: "saving" })
    const result = await attempt(where.runtime, launchTool(where.viewer.id, "chat_applyCheckpoint",
      { ...target, computerId, id }, ids.make("IdemKey")))
    const queued = Schema.is(Schema.Struct({
      org: Schema.Literal(org), project: Schema.Literal(project), thread: Schema.Literal(thread),
      computerId: Schema.Literal(computerId), id: Schema.Literal(id), queued: Schema.Literal(true),
    }))
    if (result.kind === "ok" && result.value.kind === "done" && queued(result.value.value)) {
      setChange({ kind: "queued" })
      return
    }
    const fallback = "Could not confirm the checkpoint. Check Chat and refresh before trying again."
    setChange({ kind: "failed", reason: replyFailureMessage(result, fallback) ?? fallback })
    refresh()
  }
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
      {change?.kind === "queued" ? <p role="status">Checkpoint queued. Follow progress in Chat.</p>
        : paired && canPair && !removing && pairing.checkpointVersion === 1 && idle(value.state) ? (
          automaticRelease ? (
            <div className="flex flex-col items-start gap-2 text-sm">
              Enabling local edits turns off automatic releases to main for this chat.
              <Button size="sm" type="button" disabled={saving} onClick={() => void enableLocalEdits()}>Enable local edits</Button>
            </div>
          ) : <CheckpointReview pairing={pairing} thread={thread} base={checkpointBase} saving={saving} apply={(id) => void apply(id)} />
        ) : null}
      {pending ? (
        <form className="flex flex-col gap-2" onSubmit={(event) => {
          event.preventDefault()
          event.stopPropagation()
          void submit(pairing)
        }}>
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

export function ThreadComputer({ title, ...props }: PairingProps & { readonly title: string }) {
  const { where, target } = props
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="ghost" className="h-8 gap-1.5 px-2 text-xs text-muted-foreground">
          <Icon name="desktop" />Connect computer
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Connect computer</DialogTitle>
        <DialogDescription className="wrap-anywhere">
          {target.org === where.org ? workspaceName(where) : target.org} / {where.project?.name ?? target.project} / {title}<br />
          {where.viewer.email}
        </DialogDescription>
        {open ? <PairingControls {...props} /> : null}
      </DialogContent>
    </Dialog>
  )
}
