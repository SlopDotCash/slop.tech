// spec/web/index.md, "Story: Find and manage my projects"; spec/web/index.md, "Story: Work on the design on its canvas"; spec/web/index.md, "Story: Write the stories and link them to the design"; spec/web/index.md, "Story: Send from the workspace"
import { Layer, ManagedRuntime } from "effect"
import * as KeyValueStore from "effect/persistence/KeyValueStore"
import type { Driver, Options } from "../../gen/web.conformance.ts"
import { toWorkspace, workspaceMachine, workspaceNow } from "../../src/runtime.vibe"

const open = () => ManagedRuntime.make(Layer.provide(workspaceMachine, KeyValueStore.layerMemory))

let tab = open()

const told = async (raw: unknown) => ((await tab.runPromiseExit(toWorkspace(raw)))._tag === "Success" ? "accepted" : "refused")

export const driver: Driver = {
  async reset() {
    await tab.dispose()
    tab = open()
  },
  dispatch: (_key, event) => told(event),
  receive: (_key, raw) => told(raw),
  observe: () => tab.runPromise(workspaceNow),
}

export const options: Options = { keys: ["web"] }
