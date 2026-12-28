import { WorkspaceOffer } from "@vc/billing"
import { ids, isReservedSlug, type OrgId, type ProjectId, ReleasePin, type ReservedSlug, type ThreadId } from "@vc/kit"
import { Schema } from "effect"
import { isVendor, type Vendor } from "./screens/public/catalog.ts"

export type Place =
  | "home" | "example" | "build" | "pricing" | "connect" | "start" | "signin" | "closed" | "review" | "reviewStop" | "approve"
  | "projects" | "chat" | "prd" | "design" | "ship" | "settings" | "agents" | "billing" | "team" | "account" | "staff"

export type Shell = "public" | "bare" | "org" | "project" | "person"

export type Who = "anyone" | "reviewer" | "person"

export type Param = "org" | "project" | "thread" | "section" | "target" | "link" | "ask"
export type Params = Partial<Record<Param, string>>

type RoutePattern = "/" | `/:${string}` | `/${ReservedSlug}` | `/${ReservedSlug}/${string}`

interface RouteDef {
  readonly place: Place
  readonly shell: Shell
  readonly who: Who
  readonly title: string
  readonly watches: ReadonlyArray<string>
}

export const routes = {
  "/": { place: "home", shell: "public", who: "anyone", title: "", watches: [] },
  "/examples/:project?": { place: "example", shell: "bare", who: "anyone", title: "Explore", watches: [] },
  "/pricing": { place: "pricing", shell: "public", who: "anyone", title: "Pricing", watches: [] },
  "/pricing/usage": { place: "pricing", shell: "public", who: "anyone", title: "Usage estimator", watches: [] },
  "/connect": { place: "connect", shell: "public", who: "anyone", title: "Use your agent", watches: [] },
  "/start": { place: "start", shell: "public", who: "anyone", title: "Start a project", watches: [] },
  "/signin": { place: "signin", shell: "public", who: "anyone", title: "Sign in", watches: [] },
  "/signin/consent": { place: "signin", shell: "public", who: "anyone", title: "Connect an agent", watches: [] },
  "/r/:link": { place: "review", shell: "bare", who: "reviewer", title: "Review", watches: ["project › review"] },
  "/r/stop/email": { place: "reviewStop", shell: "bare", who: "anyone", title: "Version emails", watches: [] },
  "/approve/:ask": { place: "approve", shell: "bare", who: "person", title: "Approve", watches: ["org › approvals"] },
  "/:org": { place: "projects", shell: "org", who: "person", title: "Projects", watches: ["org › billing", "D1 projects of the org"] },
  "/:org/:project/chat/:thread?": { place: "chat", shell: "project", who: "person", title: "Chat", watches: ["project › projects, pool", "thread › chat, checks, handoff"] },
  "/:org/:project/prd/:section?": { place: "prd", shell: "project", who: "person", title: "Plan", watches: ["project › prd"] },
  "/:org/:project/design": { place: "design", shell: "project", who: "person", title: "Design", watches: ["project › review"] },
  "/:org/:project/build/:thread?": { place: "build", shell: "project", who: "person", title: "Build", watches: ["thread › chat, checks"] },
  "/:org/:project/ship/:target?": { place: "ship", shell: "project", who: "person", title: "Publish", watches: ["project › hosting, builds"] },
  "/:org/:project/settings/:section?": { place: "settings", shell: "org", who: "person", title: "Project settings", watches: ["project › projects, hosting, pool", "container › containers"] },
  "/:org/agents": { place: "agents", shell: "org", who: "person", title: "Agents", watches: [] },
  "/:org/billing": { place: "billing", shell: "org", who: "person", title: "Billing", watches: ["org › billing, keys"] },
  "/:org/team/:section?": { place: "team", shell: "org", who: "person", title: "Team", watches: ["org › identity"] },
  "/account/closed": { place: "closed", shell: "bare", who: "person", title: "Your organizations", watches: [] },
  "/account/:section?": { place: "account", shell: "person", who: "person", title: "Your account", watches: ["org › approvals"] },
  "/staff/:section?": { place: "staff", shell: "person", who: "person", title: "Staff console", watches: ["Staff access", "Organization directory"] },
} as const satisfies Partial<Record<RoutePattern, RouteDef>>

export type Pattern = keyof typeof routes
export type Route = (typeof routes)[Pattern] & { readonly pattern: Pattern; readonly params: Params; readonly query: URLSearchParams }

export const spine = [
  ["chat", "Chat", "chat"],
  ["prd", "Plan", "doc"],
  ["design", "Design", "design"],
  ["build", "Build", "check"],
  ["ship", "Publish", "ship"],
] as const

export const orgPlaces = [
  ["agents", "Agents", "agents"],
  ["billing", "Billing", "receipt"],
  ["team", "Team", "team"],
] as const

export const reservedProjectNames: ReadonlySet<string> = new Set(orgPlaces.map(([place]) => place))

const decodeSegment = (segment: string) => {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

const segmentsOf = (path: string) => path.split("/").filter(Boolean).map(decodeSegment)

const patterns = (Object.keys(routes) as Pattern[]).map((pattern) => {
  const parts = segmentsOf(pattern)
  return { pattern, parts, literals: parts.filter((part) => !part.startsWith(":")).length }
})

const bind = (parts: ReadonlyArray<string>, segments: ReadonlyArray<string>): Params | undefined => {
  const required = parts.filter((part) => !part.endsWith("?")).length
  if (segments.length < required || segments.length > parts.length) return undefined
  const params: Params = {}
  for (const [i, part] of parts.entries()) {
    const segment = segments[i]
    if (!part.startsWith(":")) {
      if (segment !== part) return undefined
      continue
    }
    if (part === ":org" && segment !== undefined && isReservedSlug(segment)) return undefined
    if (segment !== undefined) params[part.slice(1).replace(/\?$/, "") as Param] = segment
  }
  return params
}

export function match(pathname: string, search = ""): Route | undefined {
  const segments = segmentsOf(pathname)
  const found = patterns
    .map((p) => ({ ...p, params: bind(p.parts, segments) }))
    .filter((p) => p.params !== undefined)
    .sort((a, b) => b.literals - a.literals)[0]
  if (found === undefined || found.params === undefined) return undefined
  return { ...routes[found.pattern], pattern: found.pattern, params: found.params, query: new URLSearchParams(search) }
}

export function href(pattern: Pattern, params: Params = {}, query: Record<string, string | undefined> | URLSearchParams = {}): string {
  const path = segmentsOf(pattern)
    .map((part) => (part.startsWith(":") ? params[part.slice(1).replace(/\?$/, "") as Param] : part))
    .filter((part): part is string => part !== undefined && part !== "")
    .map(encodeURIComponent)
    .join("/")
  const search = query instanceof URLSearchParams ? query
    : new URLSearchParams(Object.entries(query).filter((pair): pair is [string, string] => pair[1] !== undefined))
  return `/${path}${search.size ? `?${search}` : ""}`
}

export function placePattern(place: Place): Pattern {
  const found = (Object.keys(routes) as Pattern[]).find((pattern) => routes[pattern].place === place)
  if (!found) throw new Error(`No route shows ${place}`)
  return found
}

export interface SectionLinks {
  readonly id: string
  readonly links: ReadonlyArray<{ readonly spec: string; readonly story: string }>
}

export interface AliasFacts {
  readonly conversation?: { readonly from: string; readonly thread: ThreadId }
  readonly running?: ReadonlyArray<{ readonly thread: string; readonly minutes: number }>
  readonly sections?: ReadonlyArray<SectionLinks>
  readonly home?: string
}

interface Hash {
  readonly raw: string
  readonly name: string
  readonly segs: ReadonlyArray<string>
  readonly query: URLSearchParams
  readonly params: Record<string, string>
}

const dotSegment = (segment: string) => segment === "." || segment === ".."

const parseHash = (hash: string): Hash | undefined => {
  const raw = hash.replace(/^#/, "")
  const q = raw.indexOf("?")
  const [name = "", ...rest] = (q < 0 ? raw : raw.slice(0, q)).split("/")
  const segs = rest.filter(Boolean).map(decodeSegment)
  if (segs.some(dotSegment)) return undefined
  const query = new URLSearchParams(q < 0 ? "" : raw.slice(q + 1))
  return { raw, name, segs, query, params: Object.fromEntries(query) }
}

const deviceTarget: ReadonlyMap<string, string> = new Map([["ios", "ios"], ["android", "android"], ["browser", "web"], ["desktop", "macos"]])

type Where = { readonly org?: string; readonly project?: string; readonly routed: boolean; readonly search: string }
type Resolve = (h: Hash, at: Where, facts: AliasFacts) => string | undefined

const inProject = (place: string, rest: (h: Hash) => ReadonlyArray<string> = (h) => h.segs, query: (h: Hash) => Record<string, string> = (h) => h.params): Resolve =>
  (h, at) => (at.org && at.project ? `${href("/:org", { org: at.org })}/${encodeURIComponent(at.project)}/${[place, ...rest(h)].map(encodeURIComponent).join("/")}${Object.keys(query(h)).length ? `?${new URLSearchParams(query(h))}` : ""}` : undefined)

const inOrg = (place: string): Resolve => (h, at) => (at.org ? `${href("/:org", { org: at.org })}/${[place, ...h.segs].map(encodeURIComponent).join("/")}` : undefined)

const top = (pattern: Pattern, param?: Param): Resolve => (h) => {
  const query = `${new URLSearchParams(h.params)}`
  const path = href(pattern, param && h.segs[0] ? { [param]: h.segs[0] } : {})
  return `${path}${query ? `?${query}` : ""}`
}

const awaiting = (place: string): Resolve => (h, at, facts) => {
  if (at.routed) return undefined
  const to = inProject(place, () => [], () => ({}))(h, at, facts)
  return to === undefined ? undefined : `${to}${at.search}#${h.raw}`
}

const newest = (running: NonNullable<AliasFacts["running"]>) => running.reduce<(typeof running)[number] | undefined>((best, row) => (best === undefined || row.minutes < best.minutes ? row : best), undefined)

const sectionOf = (sections: ReadonlyArray<SectionLinks>, key: string) =>
  sections.find((section) => section.links.some((link) => link.spec === key || link.story === key))?.id

const storyOf = (h: Hash): string | undefined => h.params.story ?? h.segs[0]

const aliases: Readonly<Record<string, Resolve>> = {
  specs: (h, at, facts) => {
    const story = storyOf(h)
    if (story === undefined) return inProject("prd", () => [], () => ({}))(h, at, facts)
    if (facts.sections === undefined) return awaiting("prd")(h, at, facts)
    const section = sectionOf(facts.sections, h.segs[0] ?? story)
    return inProject("prd", () => (section ? [section] : []), (): Record<string, string> => (section ? { story } : {}))(h, at, facts)
  },
  runs: (h, at, facts) => {
    const device = h.params.device
    if (device) return inProject("ship", () => [deviceTarget.get(device) ?? "web"], () => ({ session: device }))(h, at, facts)
    if (facts.running === undefined) return awaiting("chat")(h, at, facts)
    const thread = newest(facts.running)?.thread
    return inProject("chat", () => (thread ? [thread] : []), (): Record<string, string> => (thread ? { panel: "checks" } : {}))(h, at, facts)
  },
  containers: inProject("settings", () => ["machines"], () => ({})),
  cache: inProject("settings", () => ["machines"], () => ({})),
  repo: inProject("settings", () => ["code"], () => ({})),
  usage: inOrg("billing"),
  prefs: top("/account/:section?", "section"),
  closed: top("/account/closed"),
  admin: top("/staff/:section?", "section"),
  home: top("/"),
  pricing: top("/pricing"),
  connect: top("/connect"),
  start: (h) => href("/start", {}, h.query),
  signin: top("/signin"),
  review: (h, at, facts) => (h.segs[0] ? href("/r/:link", { link: h.segs[0] }) : inProject("design", () => [], () => ({}))(h, at, facts)),
  projects: (_h, at) => (at.org ? href("/:org", { org: at.org }) : undefined),
  chat: inProject("chat"),
  prd: inProject("prd"),
  design: inProject("design"),
  build: inProject("build"),
  ship: inProject("ship"),
  settings: inProject("settings"),
  agents: inOrg("agents"),
  team: inOrg("team"),
}

const aliasOf = (hash: string) => {
  if (hash.length < 2) return undefined
  const h = parseHash(hash)
  return h !== undefined && Object.hasOwn(aliases, h.name) ? { h, resolve: aliases[h.name] } : undefined
}

type Address = { readonly pathname: string; readonly search: string; readonly hash: string }

const addressOf = (to: string): Address => {
  const { pathname, search, hash } = new URL(to, "http://slop.invalid")
  return { pathname, search, hash }
}

export const isConsentRoute = (route: Route) => route.pattern === "/signin/consent" ||
  (route.pattern === "/signin" && (route.query.has("sig") || route.query.has("client_id")))

const signinOnly = (route: Route | undefined) => route?.place === "signin" && !isConsentRoute(route) && !route.query.has("user_code") && !route.query.has("code") && !route.query.has("device")

export type Awaited = { readonly fact: "running" | "sections"; readonly org: string; readonly project: string } | { readonly fact: "home" }

export function awaited(route: Route | undefined, hash: string): Awaited | undefined {
  const { org, project } = route?.params ?? {}
  const h = aliasOf(hash)?.h
  if (h?.name === "runs" && !h.params.device && org && project) return { fact: "running", org, project }
  if (h?.name === "specs" && storyOf(h) !== undefined && org && project) return { fact: "sections", org, project }
  return signinOnly(route) ? { fact: "home" } : undefined
}

export function canonical(url: Address, facts: AliasFacts = {}): string | undefined {
  const route = match(url.pathname, url.search)
  if (facts.conversation?.from === `${url.pathname}${url.search}${url.hash}` &&
      (route?.place === "chat" || route?.place === "build") && !route.params.thread && !url.search && !url.hash) {
    return href(route.pattern, { ...route.params, thread: facts.conversation.thread })
  }
  if (route?.place === "example" || route?.place === "reviewStop") return undefined
  if (route?.place === "start" && route.query.has("org")) return undefined
  if (route?.place === "start" && facts.home && startReturn(route)?.offer) return facts.home
  const segments = segmentsOf(url.pathname)
  const bareProject = route === undefined && segments.length === 2 && !isReservedSlug(segments[0]) && !reservedProjectNames.has(segments[1]) && !segments.some(dotSegment)
  const at: Where = bareProject
    ? { org: segments[0], project: segments[1], routed: false, search: url.search }
    : { org: route?.params.org, project: route?.params.project, routed: route !== undefined, search: url.search }
  const alias = aliasOf(url.hash)
  const to = alias?.resolve(alias.h, at, facts) ?? (bareProject ? `${href("/:org/:project/chat/:thread?", { org: segments[0], project: segments[1] })}${url.search}` : undefined)
  const landed = to === undefined ? url : addressOf(to)
  const settled = facts.home !== undefined && signinOnly(match(landed.pathname, landed.search)) ? facts.home : to
  return settled === `${url.pathname}${url.search}${url.hash}` ? undefined : settled
}

export function approvalTarget(route: Route) {
  if (route.place !== "approve" || route.query.size !== 1) return undefined
  const key = ids.parse("AskId", route.params.ask)
  const org = ids.parse("OrgId", route.query.get("org"))
  return key && org ? { org, key } : undefined
}

// spec/billing/index.md, "Story: Know what everything costs"
const isOffer = Schema.is(WorkspaceOffer)

export function requestedOffer(query: URLSearchParams) {
  if (["plan", "points", "cadence"].some((field) => query.getAll(field).length !== 1)) return undefined
  const points = query.get("points")
  const offer = { plan: query.get("plan"), points: Number(points), cadence: query.get("cadence") }
  return String(offer.points) === points && isOffer(offer) ? offer : undefined
}

const offerQuery = ({ plan, points, cadence }: WorkspaceOffer) => ({ plan, points: String(points), cadence })

export const billingHref = (org: OrgId, offer: WorkspaceOffer) => href("/:org/billing", { org }, offerQuery(offer))

// spec/projects/index.md, "Story: Start a project from a prompt"
export type StartReturn = { readonly place: "start"; readonly mode?: "in" } & (
  | { readonly offer: WorkspaceOffer; readonly step?: never; readonly org?: never; readonly agent?: never }
  | { readonly offer?: never; readonly step: "organization"; readonly org?: never; readonly agent?: Vendor }
  | { readonly offer?: never; readonly step?: "project"; readonly org?: OrgId; readonly agent?: Vendor }
)

export function requestedAgent(query: URLSearchParams) {
  const agents = query.getAll("agent")
  return agents.length === 1 && isVendor(agents[0]) ? agents[0] : undefined
}

export function startReturn(route: Route): StartReturn | undefined {
  if (route.place !== "start") return { place: "start" }
  const orgs = route.query.getAll("org")
  const org = ids.parse("OrgId", orgs[0])
  if (orgs.length > 1 || (orgs.length > 0 && !org)) return undefined
  const modes = route.query.getAll("mode")
  const mode = modes.length === 1 && modes[0] === "in" ? "in" : undefined
  const offer = requestedOffer(route.query)
  if (offer && !org && !route.query.has("agent") && !route.query.has("step")) {
    return { place: "start", offer, mode }
  }
  const agent = requestedAgent(route.query)
  const steps = route.query.getAll("step")
  const step = steps.length === 1 ? steps[0] : undefined
  if (step === "organization") return org ? undefined : { place: "start", step, agent, mode }
  return { place: "start", org, agent, step: step === "project" ? step : undefined, mode }
}

export function startHref(target: StartReturn) {
  const { org, agent, step, mode } = target
  return href("/start", {}, target.offer ? { ...offerQuery(target.offer), mode } : { org, agent, step, mode })
}

// spec/hosting/index.md, "Story: Ship to production safely"; spec/identity/index.md, "Story: Sign in and stay signed in"
const isReleasePin = Schema.is(ReleasePin)

export function releaseQuery(pin: ReleasePin) {
  return { revision: pin.sha, revisionId: pin.revisionId, version: String(pin.version), requestSeq: String(pin.requestSeq) }
}

export function releasePin(query: URLSearchParams) {
  if (!query.has("requestSeq") && !query.has("revisionId") && !query.has("version")) return undefined
  const pin = {
    revisionId: query.get("revisionId"), sha: query.get("revision"),
    version: Number(query.get("version")), requestSeq: Number(query.get("requestSeq")),
  }
  if (!isReleasePin(pin) || query.size !== 4 ||
    String(pin.version) !== query.get("version") || String(pin.requestSeq) !== query.get("requestSeq")) return null
  return pin
}

export type ProjectReturn =
  | { readonly place: "chat"; readonly org: string; readonly project: ProjectId; readonly thread?: ThreadId }
  | { readonly place: "ship"; readonly org: string; readonly project: ProjectId; readonly request?: ReleasePin }

export function projectReturn(route: Route): ProjectReturn | undefined {
  const { org, project, target, thread } = route.params
  if (!org || (route.place !== "chat" && route.place !== "ship")) return undefined
  if (!ids.parse("OrgId", org) && !(org.length <= 40 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(org))) return undefined
  const id = ids.parse("ProjectId", project)
  if (!id) return undefined
  if (route.place === "ship") {
    const request = releasePin(route.query)
    return (target && target !== "web") || request === null ? undefined : { place: "ship", org, project: id, request }
  }
  const selected = ids.parse("ThreadId", thread)
  if (thread && !selected) return undefined
  return { place: "chat", org, project: id, thread: selected }
}

export function shipWeb(route: Route) {
  const destination = projectReturn(route)
  return destination?.place === "ship" ? destination : undefined
}
