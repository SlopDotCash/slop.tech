// spec/hosting/index.md, "Story: Preview every change"; spec/hosting/index.md, "Story: Ship to production safely"; spec/builds/index.md, "Story: Build for every screen"; spec/builds/index.md, "Story: Reach the store"; spec/builds/index.md, "Story: Try it on a device I don't own"
import type { InstanceKey, OrgId, ProjectId } from "@vc/kit"
import { Schema } from "effect"
import type { Watch } from "../../frames.vibe"

export const targets = [
  ["web", "Web"],
  ["pwa", "PWA"],
  ["ios", "iOS"],
  ["android", "Android"],
  ["macos", "macOS"],
  ["windows", "Windows"],
] as const

export type TargetId = (typeof targets)[number][0]
export type StoreTargetId = "ios" | "android"
export type DesktopTargetId = "macos" | "windows"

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

const NeedSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  done: Schema.Boolean,
  upload: Schema.optional(Schema.String),
  link: Schema.optional(Schema.String),
  reused: Schema.optional(Schema.Boolean),
})

const BuildSchema = Schema.Struct({
  n: Schema.Number,
  state: State,
  step: Schema.String,
  track: Schema.optional(Schema.String),
  review: Schema.optional(Schema.Boolean),
  rejected: Schema.optional(Schema.String),
  live: Schema.optional(Schema.String),
  released: Schema.optional(Schema.Boolean),
})

const TargetSchema = Schema.Struct({
  id: Schema.Literals(["ios", "android", "macos", "windows"]),
  needs: Schema.Array(NeedSchema),
  builds: Schema.Array(BuildSchema),
  testers: Schema.Array(Schema.String),
  feedUrl: Schema.optional(Schema.String),
})

const SessionSchema = Schema.Struct({
  id: Schema.String,
  device: Schema.Literals(["ios", "android", "browser", "desktop"]),
  state: Schema.Literals(["run", "ended"]),
  idleMinutes: Schema.Number,
  recordingUrl: Schema.optional(Schema.String),
  daysLeft: Schema.optional(Schema.Number),
})

export const ShipFrameSchema = Schema.Struct({
  web: WebSchema,
  pwa: Schema.Struct({ installable: Schema.Boolean, manifestUrl: Schema.String }),
  targets: Schema.Array(TargetSchema),
  sessions: Schema.Array(SessionSchema),
})

export type WebFrame = Schema.Schema.Type<typeof WebSchema>
export type TargetFrame = Schema.Schema.Type<typeof TargetSchema>
export type NeedRow = Schema.Schema.Type<typeof NeedSchema>
export type BuildRow = Schema.Schema.Type<typeof BuildSchema>
export type SessionRow = Schema.Schema.Type<typeof SessionSchema>
export type ShipFrame = Schema.Schema.Type<typeof ShipFrameSchema>

export const shipOf = (org: OrgId, project: ProjectId): Watch<ShipFrame> => ({
  schema: ShipFrameSchema,
  cell: { kind: "project", org, project },
  area: "hosting",
  key: "ship" as InstanceKey,
})

export const emptyTarget = (id: TargetFrame["id"]): TargetFrame => ({ id, needs: [], builds: [], testers: [] })

export const storeNames: Readonly<Record<StoreTargetId, { readonly track: string; readonly review: string; readonly store: string }>> = {
  ios: { track: "TestFlight", review: "Apple review", store: "App Store" },
  android: { track: "Play testing", review: "Play review", store: "Google Play" },
}

export const deviceNames: Readonly<Record<SessionRow["device"], string>> = {
  ios: "iOS Simulator",
  android: "Android Emulator",
  browser: "Browser",
  desktop: "Desktop",
}

export const SESSION_IDLE_LIMIT = 10

export interface ShipAct {
  readonly busy: boolean
  readonly run: (tool: string, input: Record<string, unknown>, message: string) => Promise<boolean>
}

export const toBase64 = async (file: File): Promise<string> => {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}
