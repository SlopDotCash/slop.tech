// spec/models/index.md, "Story: Record every model call"
import { Effect, Exit } from "effect"
import type { Driver, Options } from "../../gen/models.conformance.ts"
import type { Call, Event, Party } from "../../gen/models.ts"
import { modelsMachine } from "../../src/index.ts"
import { asParty } from "../../src/sender.auth.vibe"

let states = new Map<string, Call>()

const parties: ReadonlyArray<unknown> = ["Chat", "Builds", "Box", "Gateway", "Projects"]

function isParty(by: unknown): by is Party {
  return parties.includes(by)
}

export const driver: Driver = {
  reset() {
    states = new Map<string, Call>()
  },
  async dispatch(key: string, event: Event, by?: unknown) {
    if (!isParty(by)) return "refused"
    const current = states.get(key) ?? modelsMachine.initial
    const result = await Effect.runPromiseExit(modelsMachine.apply(current, event, asParty(by)))
    if (Exit.isFailure(result)) return "refused"
    states.set(key, result.value)
    return "accepted"
  },
  observe(key: string) {
    return states.get(key) ?? modelsMachine.initial
  },
  async receive(key: string, raw: unknown, by?: unknown) {
    const decoded = await Effect.runPromiseExit(modelsMachine.decodeEvent(raw))
    if (Exit.isFailure(decoded)) return "refused"
    return driver.dispatch(key, decoded.value, by)
  },
}

export const options: Options = { keys: ["call-1"] }
