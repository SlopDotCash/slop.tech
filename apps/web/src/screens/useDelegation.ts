// spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"; spec/review/index.md, "Story: Comment and approve as a client"
import { useToast } from "@repo/ui"
import { ids, type IdemKey } from "@vc/kit"
import { Schema } from "effect"
import { useRef } from "react"
import { navigate, trackVisit } from "../location.ts"
import { confirmedRefusal, replyFailureMessage } from "../projects.ts"
import { attempt } from "../run.ts"
import { to, type Where } from "../shell/where.ts"
import { launchTool } from "../transport.vibe"

type Delegation =
  | {
    readonly tool: "prd_sendToAgent"
    readonly input: { readonly section: string; readonly id: number; readonly expectedVersion?: number; readonly expectedSpecVersion?: number }
    readonly focus: { readonly section: string; readonly story: string }
    readonly previous?: string
  }
  | {
    readonly tool: "review_sendToAgent"
    readonly input: {
      readonly comment: number
      readonly expected: { readonly version: number; readonly threadId: string; readonly sha: string }
    }
  }

const storyReceipt = Schema.is(Schema.Struct({
  thread: Schema.String,
  state: Schema.Struct({ prdVersion: Schema.Int }),
  standings: Schema.Array(Schema.Struct({ id: Schema.Int, specVersion: Schema.Int })),
}))
const reviewReceipt = Schema.is(Schema.Struct({
  thread: Schema.String,
  state: Schema.Struct({ version: Schema.Int }),
}))

function confirmedThread(request: Delegation, receipt: unknown) {
  if (request.tool === "review_sendToAgent") {
    const { expected } = request.input
    if (!reviewReceipt(receipt) || receipt.thread === expected.threadId || receipt.state.version !== expected.version) return undefined
  } else {
    const { id, expectedVersion, expectedSpecVersion } = request.input
    if (!storyReceipt(receipt) || receipt.thread === request.previous ||
        (expectedVersion !== undefined && receipt.state.prdVersion !== expectedVersion)) return undefined
    const standing = receipt.standings.filter((row) => row.id === id)
    if (standing.length !== 1 || (expectedSpecVersion !== undefined && standing[0]?.specVersion !== expectedSpecVersion)) return undefined
  }
  return ids.parse("ThreadId", receipt.thread)
}

type Matches = (request: Delegation, thread?: string) => boolean
const pending = new WeakMap<Where["runtime"], Map<string, IdemKey>>()

export function useDelegation({ viewer, runtime, org, route }: Where, setBusy: (busy: boolean) => void, matches: Matches) {
  const { toast } = useToast()
  const view = useRef<{ node: HTMLElement; matches: Matches } | null>(null)
  const container = (node: HTMLElement | null) => {
    view.current = node ? { node, matches } : null
  }
  const send = async (request: Delegation) => {
    const project = route.params.project
    const target = view.current
    if (!project || !target || !target.matches(request)) return
    const stillHere = trackVisit()
    const signature = JSON.stringify([viewer.id, org, project, request])
    const requests = pending.get(runtime) ?? new Map<string, IdemKey>()
    pending.set(runtime, requests)
    const key = requests.get(signature) ?? ids.make("IdemKey")
    requests.set(signature, key)
    setBusy(true)
    const outcome = await attempt(runtime, launchTool(viewer.id, request.tool, { org, project, ...request.input }, key))
    setBusy(false)
    const thread = outcome.kind === "ok" && outcome.value.kind === "done" ? confirmedThread(request, outcome.value.value) : undefined
    if ((thread || confirmedRefusal(outcome)) && requests.get(signature) === key) requests.delete(signature)
    const latest = view.current
    if (!stillHere() || !latest || latest.node !== target.node || !latest.matches(request, thread)) return
    if (!thread) {
      toast({ title: replyFailureMessage(outcome, "Could not start a thread") ?? "Thread not confirmed", variant: "danger" })
      return
    }
    if (request.tool === "review_sendToAgent") {
      toast({ title: `Comment ${request.input.comment} sent to an agent`, variant: "success" })
      navigate(to.chat(org, project, thread))
    } else navigate(to.spine(org, project, "chat", thread, request.focus))
  }
  return { container, send }
}
