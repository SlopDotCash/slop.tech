import { ids } from "@vc/kit"
import type { PaidPlan } from "../gen/billing__prices.ts"
import type { Shelf } from "../gen/web.ts"

export const tabs = [
  ["design", "Design"],
  ["stories", "Stories"],
  ["app", "App"],
] as const

export type Tab = (typeof tabs)[number][0]

export type Pane = Tab | "history" | "domain"

const panePath = (pane: Pane) => (pane === "domain" ? "app/domain" : pane)

export type StaffPage =
  | { readonly kind: "find" }
  | { readonly kind: "cost" }
  | { readonly kind: "builds" }
  | { readonly kind: "reports" }
  | { readonly kind: "names" }
  | { readonly kind: "log" }
  | { readonly kind: "person"; readonly person: string; readonly opening: string }
  | { readonly kind: "project"; readonly org: string; readonly project: string; readonly opening: string }
  | { readonly kind: "record"; readonly trace: string; readonly org: string; readonly project: string; readonly opening: string }

export const staffTabs = [
  ["find", "Find"],
  ["cost", "Cost"],
  ["builds", "Failed builds"],
  ["reports", "Reports"],
  ["names", "Reserved names"],
  ["log", "Activity"],
] as const

export type StaffTab = (typeof staffTabs)[number][0]

const places = {
  pricing: "Pricing",
  billing: "Plan and billing",
  people: "People",
  settings: "Settings",
  help: "Help",
  privacy: "Privacy",
} as const

export type Place = keyof typeof places

export type Route =
  | { readonly kind: "home" }
  | { readonly kind: "signin"; readonly invite: string | undefined; readonly invitedAs: string | undefined; readonly plan: PaidPlan | undefined; readonly next: string | undefined }
  | { readonly kind: "projects"; readonly shelf: Shelf; readonly team: string | undefined }
  | { readonly kind: "project"; readonly project: string; readonly pane: Pane; readonly sharing: boolean; readonly story?: string }
  | { readonly kind: "shared"; readonly org: string; readonly project: string; readonly link: string }
  | { readonly kind: "report"; readonly page: string }
  | { readonly kind: "place"; readonly place: Place; readonly plan: PaidPlan | undefined; readonly from: string | undefined }
  | { readonly kind: "staff"; readonly page: StaffPage }
  | { readonly kind: "changePlan" }
  | { readonly kind: "notFound" }

const openingParam = (opening: string) => (opening === "" ? "" : `&opening=${encodeURIComponent(opening)}`)

export const to = {
  home: "/",
  changePlan: "/billing?change=1",
  signin: "/signin",
  invite: (org: string, invitedAs?: string) => `/signin?invite=${encodeURIComponent(org)}${invitedAs === undefined ? "" : `#for=${encodeURIComponent(invitedAs)}`}`,
  choose: (plan: PaidPlan) => `/signin?plan=${plan}`,
  sharedAs: (invitedAs: string) => `/signin#for=${encodeURIComponent(invitedAs)}`,
  chosen: (plan: PaidPlan) => `/pricing?plan=${plan}`,
  projects: "/projects",
  team: (org: string) => (org === "" ? "/projects" : `/projects?team=${encodeURIComponent(org)}`),
  deleted: "/projects/deleted",
  sharedWithMe: "/projects/shared",
  story: (project: string, id: number) => `/p/${encodeURIComponent(project)}/stories#story-${id}`,
  tab: (project: string, pane: Pane) => `/p/${encodeURIComponent(project)}/${panePath(pane)}`,
  share: (project: string, pane: Pane) => `/p/${encodeURIComponent(project)}/${panePath(pane)}?dialog=share`,
  shared: (org: string, project: string, link: string) => `/s/${encodeURIComponent(org)}/${encodeURIComponent(project)}/${encodeURIComponent(link)}`,
  report: (page: string) => `/report?page=${encodeURIComponent(page)}`,
  place: (place: Place) => `/${place}`,
  plansFrom: (project: string) => `/pricing?from=${encodeURIComponent(project)}`,
  staff: (tab: StaffTab) => (tab === "find" ? "/staff" : `/staff/${tab}`),
  staffPerson: (person: string, opening = "") => `/staff/person?id=${encodeURIComponent(person)}${openingParam(opening)}`,
  staffProject: (org: string, project: string, opening = "") => `/staff/project?org=${encodeURIComponent(org)}&project=${encodeURIComponent(project)}${openingParam(opening)}`,
  staffRecord: (trace: string, org: string, project: string, opening = "") => `/staff/record?trace=${encodeURIComponent(trace)}&org=${encodeURIComponent(org)}&project=${encodeURIComponent(project)}${openingParam(opening)}`,
} as const

export function returnPath(route: Route): string | undefined {
  if (route.kind === "changePlan") return to.changePlan
  if (route.kind === "projects") {
    if (route.shelf === "SharedWithMe") return to.sharedWithMe
    if (route.shelf === "DeletedProjects") return to.deleted
    return to.team(ids.parse("OrgId", route.team) ?? "")
  }
  if (route.kind === "place" && route.place !== "privacy" && route.place !== "pricing") return to.place(route.place)
  if (route.kind !== "project" || !ids.parse("ProjectId", route.project)) return undefined
  const path = route.sharing ? to.share(route.project, route.pane) : to.tab(route.project, route.pane)
  return path + (route.story ?? "")
}

/** @throws {never} */
export function withQuery(path: string, params: Readonly<Record<string, string>>) {
  const target = path.split("#", 1)[0] ?? ""
  return `${target}${target.includes("?") ? "&" : "?"}${new URLSearchParams(params).toString()}${path.slice(target.length)}`
}

const staffPageOf = (segment: string | undefined, search: string): StaffPage | undefined => {
  if (segment === undefined) return { kind: "find" }
  if (segment === "cost" || segment === "builds" || segment === "reports" || segment === "names" || segment === "log") return { kind: segment }
  const opening = param(search, "opening") ?? ""
  if (segment === "person") return { kind: "person", person: param(search, "id") ?? "", opening }
  if (segment === "project") return { kind: "project", org: param(search, "org") ?? "", project: param(search, "project") ?? "", opening }
  if (segment === "record") return { kind: "record", trace: param(search, "trace") ?? "", org: param(search, "org") ?? "", project: param(search, "project") ?? "", opening }
  return undefined
}

const decodeSegment = (segment: string) => {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

const isPane = (segment: string | undefined): segment is Pane => segment === "history" || tabs.some(([tab]) => tab === segment)

const isPlace = (segment: string | undefined): segment is Place => segment !== undefined && Object.hasOwn(places, segment)

const param = (search: string, name: string) => new URLSearchParams(search).get(name) || undefined

export const featuredPlans = {
  monthly: ["Pro100", "Business200"],
  yearly: ["Pro100Annual", "Business200Annual"],
} as const satisfies Record<string, ReadonlyArray<PaidPlan>>

const isPaidPlan = (value: string | undefined): value is PaidPlan =>
  Object.values(featuredPlans).some((offers) => offers.some((plan) => plan === value))

const printable = (value: string) => [...value].every((char) => char.charCodeAt(0) > 0x1f && char.charCodeAt(0) !== 0x7f)

const isOwnPath = (value: string) => value.startsWith("/") && !value.includes("//") && !value.includes("\\") && printable(value)

const nextIn = (search: string) => {
  const next = param(search, "next")
  return next !== undefined && isOwnPath(next) ? next : undefined
}

const planIn = (search: string) => {
  const plan = param(search, "plan")
  return isPaidPlan(plan) ? plan : undefined
}

export function match(pathname: string, search = "", hash = ""): Route {
  const segments = pathname.split("/").filter(Boolean).map(decodeSegment)
  const [first, second, third, ...rest] = segments
  if (segments.length === 0) return { kind: "home" }
  if (first === "signin" && second === undefined) return { kind: "signin", invite: param(search, "invite"), invitedAs: param(hash.slice(1), "for"), plan: planIn(search), next: nextIn(search) }
  if (first === "projects" && (second === undefined || ((second === "deleted" || second === "shared") && third === undefined))) {
    return { kind: "projects", shelf: second === "deleted" ? "DeletedProjects" : second === "shared" ? "SharedWithMe" : "MyProjects", team: second === undefined ? param(search, "team") : undefined }
  }
  if (first === "s" && second !== undefined && third !== undefined && rest.length === 1 && rest[0] !== "") return { kind: "shared", org: second, project: third, link: rest[0] ?? "" }
  if (first === "report" && second === undefined) return { kind: "report", page: param(search, "page") ?? "" }
  if (first === "billing" && second === undefined && param(search, "change") === "1") return { kind: "changePlan" }
  if (isPlace(first) && second === undefined) return { kind: "place", place: first, plan: first === "pricing" ? planIn(search) : undefined, from: first === "pricing" ? param(search, "from") : undefined }
  if (first === "p" && second !== undefined && isPane(third) && rest.length === 0) {
    const story = third === "stories" && /^#story-[0-9]+$/.test(hash) ? { story: hash } : {}
    return { kind: "project", project: second, pane: third, sharing: param(search, "dialog") === "share", ...story }
  }
  if (first === "p" && second !== undefined && third === "app" && rest.length === 1 && rest[0] === "domain") return { kind: "project", project: second, pane: "domain", sharing: param(search, "dialog") === "share" }
  const staff = first === "staff" && third === undefined ? staffPageOf(second, search) : undefined
  if (staff !== undefined) return { kind: "staff", page: staff }
  return { kind: "notFound" }
}

export const visitedLink = (pathname: string): string | undefined => {
  const route = match(pathname)
  return route.kind === "shared" ? route.link : undefined
}

export function canonical(pathname: string, hash = ""): string | undefined {
  const segments = pathname.split("/").filter(Boolean)
  if (segments.length === 0 && hash.startsWith("#signin")) {
    const query = new URLSearchParams(hash.slice("#signin".length))
    const invitedAs = query.get("for")
    query.delete("for")
    const rest = query.toString()
    return `/signin${rest ? `?${rest}` : ""}${invitedAs ? `#for=${encodeURIComponent(invitedAs)}` : ""}`
  }
  if (segments.length === 1 && segments[0] === "plan") return to.place("billing")
  if (segments.length === 2 && segments[0] === "p") return to.tab(decodeSegment(segments[1] ?? ""), "design")
  return undefined
}

export const paneTitle = (pane: Pane): string => pane === "history" ? "Version history" : pane === "domain" ? "Domain" : tabs.find(([tab]) => tab === pane)?.[1] ?? "Project"

const staffTitles: Readonly<Record<StaffPage["kind"], string>> = { find: "Find", cost: "Cost", builds: "Failed builds", reports: "Reports", names: "Reserved names", log: "Activity", person: "Person", project: "Project", record: "Record" }

export function titleOf(route: Route): string {
  if (route.kind === "changePlan") return "Change plan"
  if (route.kind === "signin") return "Sign in"
  if (route.kind === "projects") return route.shelf === "DeletedProjects" ? "Deleted projects" : route.shelf === "SharedWithMe" ? "Shared with me" : "Projects"
  if (route.kind === "shared") return "Shared design"
  if (route.kind === "report") return "Report this page"
  if (route.kind === "project") return paneTitle(route.pane)
  if (route.kind === "place") return places[route.place]
  if (route.kind === "staff") return `${staffTitles[route.page.kind]} · Staff`
  if (route.kind === "notFound") return "Not found"
  return ""
}
