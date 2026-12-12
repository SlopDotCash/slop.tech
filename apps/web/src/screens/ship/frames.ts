// spec/hosting/index.md, "Story: Preview every change"; spec/hosting/index.md, "Story: Ship to production safely"; spec/builds/index.md, "Story: Build for every screen"; spec/builds/index.md, "Story: Reach the store"; spec/builds/index.md, "Story: Try it on a device I don't own"
import { ids, type InstanceKey, type OrgId, type ProjectId } from "@vc/kit"
import { Schema } from "effect"
import type { Watch } from "../../frames.vibe"
import { studioThread, type Where } from "../../shell/where.ts"

export function releaseSelection(where: Where) {
  const query = where.route.query
  const selection = studioThread(where)
  const selected = ids.parse("ThreadId", selection)
  const revision = query.get("revision") ?? undefined
  const invalid = (selection !== undefined && !selected) || query.getAll("thread").length > 1 || query.getAll("revision").length > 1
  return { selected, revision, invalid }
}

export const targets = [
  ["web", "Web"],
  ["pwa", "PWA"],
  ["ios", "iOS"],
  ["android", "Android"],
  ["macos", "macOS"],
  ["windows", "Windows"],
  ["linux", "Linux"],
] as const

export type TargetId = (typeof targets)[number][0]
export type NativeId = Exclude<TargetId, "web" | "pwa">

export const isTarget = (value: string | undefined): value is TargetId => targets.some(([id]) => id === value)

export const State = Schema.Literals(["ok", "run", "wait", "fail", "off"])
export type StateKind = Schema.Schema.Type<typeof State>

export const stateVariant: Readonly<Record<StateKind, "success" | "info" | "warning" | "danger" | "neutral">> = {
  ok: "success",
  run: "info",
  wait: "warning",
  fail: "danger",
  off: "neutral",
}

const PreviewSchema = Schema.Struct({ version: Schema.String, title: Schema.String, url: Schema.String, state: State })
const DeploySchema = Schema.Struct({ v: Schema.String, what: Schema.String, minutesAgo: Schema.Number, live: Schema.optional(Schema.Boolean) })
const RestorePointSchema = Schema.Struct({ id: Schema.String, label: Schema.String, minutesAgo: Schema.Number })
const ServiceSchema = Schema.Struct({ kind: Schema.Literals(["postgres", "redis", "service"]), state: Schema.Literals(["off", "on"]), monthCents: Schema.Number })
const LogSchema = Schema.Struct({ at: Schema.String, verb: Schema.String, path: Schema.String, status: Schema.Number, ms: Schema.Number })

const WebSchema = Schema.Struct({
  production: Schema.optional(Schema.Struct({ version: Schema.String, url: Schema.String, state: Schema.Literals(["live", "stopped"]) })),
  previews: Schema.Array(PreviewSchema),
  deploys: Schema.Array(DeploySchema),
  restorePoints: Schema.Array(RestorePointSchema),
  services: Schema.Array(ServiceSchema),
  health: Schema.Struct({ requests: Schema.Number, errors: Schema.Number, costCents: Schema.Number, logs: Schema.Array(LogSchema) }),
})

export const ShipFrameSchema = Schema.Struct({
  web: WebSchema,
  pwa: Schema.Struct({ installable: Schema.Boolean, manifestUrl: Schema.String }),
})

export type WebFrame = Schema.Schema.Type<typeof WebSchema>
export type ShipFrame = Schema.Schema.Type<typeof ShipFrameSchema>

export const shipOf = (org: OrgId, project: ProjectId): Watch<ShipFrame> => ({
  schema: ShipFrameSchema,
  cell: { kind: "project", org, project },
  area: "hosting",
  key: "ship" as InstanceKey,
})

export const deviceTargets = {
  web: { target: "Web", device: "browser", action: "Try in browser" },
  pwa: { target: "WebApp", device: "browser", action: "Try PWA in browser" },
  ios: { target: "Ios", device: "ios", action: "Try on iPhone" },
  android: { target: "Android", device: "android", action: "Try on Android" },
  macos: { target: "MacOs", device: "desktop", action: "Try on Mac" },
  windows: { target: "Windows", device: "desktop", action: "Try on PC" },
  linux: { target: "Linux", device: "desktop", action: "Try on Linux" },
} as const satisfies Record<TargetId, { readonly target: string; readonly device: string; readonly action: string }>

export const secureUrl = (target: string | undefined) => {
  if (target === undefined || !URL.canParse(target)) return undefined
  const url = new URL(target)
  return url.protocol === "https:" && !url.username && !url.password ? url : undefined
}

export const SESSION_IDLE_LIMIT = 10

export interface ShipAct {
  readonly busy: boolean
  readonly run: (tool: string, input: Record<string, unknown>, message: string) => Promise<boolean>
}
