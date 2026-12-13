import { PlanSchema, type Plan } from "@vc/hosting"
import { Schema } from "effect"
import * as Option from "effect/Option"
import type { ParsedHost } from "./hostname.ts"
import type { RefusalSpec } from "./security.ts"

export type RouteEnv = "preview" | "production"

const AppRoute = Schema.Struct({
  org: Schema.String,
  project: Schema.String,
  preview: Schema.String,
  published: Schema.String,
  audience: Schema.Literals(["Invited", "Anyone"]),
  epoch: Schema.Number,
  previewDown: Schema.Boolean,
  publishedState: Schema.Literals(["none", "answers", "stopped", "paused", "down"]),
  plan: Schema.optionalKey(PlanSchema),
  previewPuzzleOnly: Schema.optionalKey(Schema.Boolean),
  publishedPuzzleOnly: Schema.optionalKey(Schema.Boolean),
})
export type AppRoute = typeof AppRoute.Type

const unplannedRoom: Plan = "Builder"

/** @throws {never} */
function planOf(app: AppRoute): Plan {
  return app.plan ?? unplannedRoom
}

const NameRoute = Schema.Struct({ name: Schema.String, app: Schema.String })
export type NameRoute = typeof NameRoute.Type

const DomainRoute = Schema.Struct({
  host: Schema.String,
  bare: Schema.String,
  app: Schema.String,
  standing: Schema.Literals(["setting_up", "active", "needs_attention", "disconnecting"]),
})
export type DomainRoute = typeof DomainRoute.Type

const ForwardRoute = Schema.Struct({ app: Schema.String, host: Schema.String })
export type ForwardRoute = typeof ForwardRoute.Type

export const routeKeys = {
  app: (app: string): string => `app:${app}`,
  name: (name: string): string => `name:${name.toLowerCase()}`,
  named: (app: string): string => `named:${app}`,
  domain: (host: string): string => `domain:${host.toLowerCase()}`,
  forwards: (app: string): string => `forwards:${app}`,
  erase: (app: string): string => `erase:${app}`,
}

export interface RouteStore {
  readonly read: (key: string) => Promise<unknown>
}

export interface KvNamespaceLike {
  readonly get: (key: string, type: "text") => Promise<string | null>
}

export interface MemoryRouteStore extends RouteStore {
  /** @throws {never} */ readonly put: (key: string, record: unknown) => void
  /** @throws {never} */ readonly remove: (key: string) => void
}

/** @throws {never} */
function parsed(raw: string | null): unknown {
  if (raw === null) return undefined
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return undefined
  }
}

/** @throws {never} */
export function kvRouteStore(kv: KvNamespaceLike): RouteStore {
  return { read: async (key) => parsed(await kv.get(key, "text")) }
}

/** @throws {never} */
export function memoryRouteStore(): MemoryRouteStore {
  const entries = new Map<string, unknown>()
  return {
    read: (key) => Promise.resolve(entries.get(key)),
    put: (key, record) => {
      entries.set(key, record)
    },
    remove: (key) => {
      entries.delete(key)
    },
  }
}

async function readAs<A>(store: RouteStore, schema: Schema.Codec<A>, key: string): Promise<A | undefined> {
  return Option.getOrUndefined(Schema.decodeUnknownOption(schema)(await store.read(key)))
}

export type Resolved =
  | { readonly kind: "serve"; readonly org: string; readonly project: string; readonly script: string; readonly env: RouteEnv; readonly epoch: number; readonly plan: Plan; readonly planHeard: boolean; readonly puzzleOnly: boolean }
  | { readonly kind: "preview"; readonly org: string; readonly project: string; readonly script: string; readonly env: RouteEnv; readonly audience: AppRoute["audience"]; readonly epoch: number; readonly plan: Plan; readonly planHeard: boolean; readonly puzzleOnly: boolean }
  | { readonly kind: "refuse"; readonly org?: string; readonly project?: string; readonly refusal: RefusalSpec }
  | { readonly kind: "forward"; readonly host: string }

const notFound: Resolved = {
  kind: "refuse",
  refusal: { status: 404, code: "route_not_found", title: "Not Found", detail: "No app is published at this address." },
}

/** @throws {never} */
function refuse(app: AppRoute, refusal: RefusalSpec): Resolved {
  return { kind: "refuse", org: app.org, project: app.project, refusal }
}

/** @throws {never} */
function servePublished(app: AppRoute): Resolved {
  switch (app.publishedState) {
    case "answers":
      return { kind: "serve", org: app.org, project: app.project, script: app.published, env: "production", epoch: app.epoch, plan: planOf(app), planHeard: app.plan !== undefined, puzzleOnly: app.publishedPuzzleOnly === true }
    case "none":
    case "stopped":
      return refuse(app, { status: 404, code: "not_published", title: "Not Published", detail: "This app is not published right now." })
    case "paused":
      return refuse(app, { status: 503, code: "app_paused", title: "App Paused", detail: "This app is paused until its owner chooses a plan.", retryAfter: 300 })
    case "down":
      return refuse(app, { status: 410, code: "taken_down", title: "Taken Down", detail: "This app was taken down for breaking the rules." })
    default: {
      const _exhaustive: never = app.publishedState
      return _exhaustive
    }
  }
}

/** @throws {never} */
function servePreview(app: AppRoute): Resolved {
  if (app.preview === "") return refuse(app, { status: 404, code: "no_preview", title: "No Preview Yet", detail: "This app has no preview yet." })
  if (app.previewDown) return refuse(app, { status: 410, code: "taken_down", title: "Taken Down", detail: "This preview was taken down for breaking the rules." })
  return { kind: "preview", org: app.org, project: app.project, script: app.preview, env: "preview", audience: app.audience, epoch: app.epoch, plan: planOf(app), planHeard: app.plan !== undefined, puzzleOnly: app.previewPuzzleOnly === true }
}

async function appNamed(store: RouteStore, name: string): Promise<string | undefined> {
  const claim = await readAs(store, NameRoute, routeKeys.name(name))
  if (claim === undefined) return undefined
  const current = await readAs(store, NameRoute, routeKeys.named(claim.app))
  return current === undefined || current.name !== claim.name ? undefined : claim.app
}

async function servedApp(store: RouteStore, named: string, part: "preview" | "published"): Promise<Resolved> {
  if (part === "published") {
    const forwarded = await readAs(store, ForwardRoute, routeKeys.forwards(named))
    if (forwarded !== undefined && forwarded.app === named) return { kind: "forward", host: forwarded.host }
  }
  const app = await readAs(store, AppRoute, routeKeys.app(named))
  if (app === undefined) return notFound
  return part === "preview" ? servePreview(app) : servePublished(app)
}

export async function resolveRoute(store: RouteStore, host: Exclude<ParsedHost, { readonly kind: "invalid" }>): Promise<Resolved> {
  if (host.kind === "app") {
    const named = await appNamed(store, host.name)
    return named === undefined ? notFound : servedApp(store, named, host.part)
  }
  const domain = await readAs(store, DomainRoute, routeKeys.domain(host.host))
  if (domain === undefined || domain.standing === "disconnecting") return notFound
  if (domain.standing === "active" && domain.host !== host.host) return { kind: "forward", host: domain.host }
  if (domain.standing === "setting_up") {
    return {
      kind: "refuse",
      refusal: { status: 404, code: "domain_setting_up", title: "Setting Up", detail: "This domain is still being connected. Check again in a few minutes." },
    }
  }
  if (domain.standing === "needs_attention") {
    return {
      kind: "refuse",
      refusal: { status: 404, code: "domain_needs_attention", title: "Needs Attention", detail: "This domain's record at its domain company needs attention." },
    }
  }
  const app = await readAs(store, AppRoute, routeKeys.app(domain.app))
  return app === undefined ? notFound : servePublished(app)
}
