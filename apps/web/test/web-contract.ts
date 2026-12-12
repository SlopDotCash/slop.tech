// spec/delivery/index.md, "Story: Nothing is lost and nothing is taken twice"
import { areas, managedAreas, offers, reviewWebInput } from "@vc/control"
import { ids } from "@vc/kit"
import { Option, Schema } from "effect"
import { afterEach, assert } from "vitest"

const session = { kind: "session", via: "web", person: ids.make("PersonId") } as const
export const webAreas = managedAreas(areas)
export const webTools = new Map(webAreas.flatMap((area) => area.tools)
  .filter((tool) => offers(session, tool))
  .map((tool) => [tool.instance.fullName, tool.input as Schema.Codec<unknown>]))

const invalidRequests = new Set<string>()

export function webRequest(method: string | undefined, name: string, body: unknown) {
  const input = webTools.get(name)
  const handled = reviewWebInput(name, body)
  const keyed = name.startsWith("approvals_") && typeof body === "object" && body !== null && "key" in body && ids.parse("AskId", body.key)
  const valid = handled?.valid ?? (input && Option.isSome(Schema.decodeUnknownOption(input)(body, keyed ? { onExcessProperty: "error" } : undefined)))
  if (method === "POST" && valid) return true
  invalidRequests.add(`${method} ${name}: ${input ? "invalid input" : "unavailable on the Web"}`)
  return false
}

afterEach(() => {
  const rejected = [...invalidRequests]
  invalidRequests.clear()
  assert.deepStrictEqual(rejected, [], "The deployed service would reject these requests")
})

// spec/approvals/index.md, "Story: Step up for anything risky"
export const pending = ids.make("AskId")
export const expired = ids.make("AskId")
export const mismatched = ids.make("AskId")
export const policy = { paired: ["Email"], quiet: false, limit: 500, needing: ["ProductionDeploy", "StoreSubmission", "DatabaseRestore", "EditSecrets"] }

export function approvalServer(org: string, change: "ProductionDeploy" | "CapRaise", cents: number) {
  const challenge = ids.make("AskId")
  const state = { kind: "Approval", raisedBy: "Person", bySelf: false, status: "Pending", change, cents }
  const refused = { status: 403, reply: { kind: "refused", why: { kind: "NoLease" } } }
  let request: { idem: string; verified: boolean } | undefined
  return {
    frames: {
      [`org:${org}/approvals/${pending}`]: state,
      [`org:${org}/approvals/${expired}`]: { ...state, status: "Expired" },
      [`org:${org}/approvals/${mismatched}`]: state,
    },
    verify(ask: unknown) {
      if (!request || ask !== challenge) return false
      request.verified = true
      return true
    },
    handle(tool: string, body: Record<string, unknown>, ask: unknown, idem: unknown) {
      if (body.org !== org || typeof idem !== "string" || !idem) return refused
      if (tool === "approvals_readPending") {
        if (body.key !== pending && body.key !== expired && body.key !== mismatched) return refused
        const current = body.key === expired ? { ...state, status: "Expired" } : { ...state }
        const value = { org, key: body.key === mismatched ? pending : body.key, state: current, requiresPasskey: true }
        return { status: 200, reply: { kind: "done", seq: 0, value } }
      }
      if (body.key !== pending || body.cents !== cents || body.change !== change || state.status !== "Pending") return refused
      if (tool === "approvals_refuse") state.status = "Refused"
      else if (tool === "approvals_presentPasskey" && body.approve === true) {
        if (!ask) {
          request = { idem, verified: false }
          const url = `/approve/${challenge}?${new URLSearchParams({ cell: `org:${org}` })}`
          return { status: 403, reply: { kind: "refused", why: { kind: "NeedsBrowser", url } } }
        }
        if (!request?.verified || ask !== challenge || idem !== request.idem) return refused
        state.status = "Approved"
      } else return refused
      return { status: 200, reply: { kind: "done", seq: 2, value: { after: { ...state } }, after: { ...state } } }
    },
  }
}
