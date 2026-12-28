// spec/identity/index.md, "Story: Sign in and stay signed in"
import { useToast } from "@repo/ui"
import { ids, type OrgId } from "@vc/kit"
import { useState } from "react"
import type { OrgFrame, ProjectRow, WaitRow } from "../frames.vibe"
import { useLive } from "../live.ts"
import { navigate } from "../location.ts"
import { href, placePattern, releasePin, releaseQuery, type Route, type spine } from "../routes.ts"
import { attempt } from "../run.ts"
import { signOut, staffAccess, type OrgLink, type Viewer } from "../session.vibe"
import type { AppRuntime } from "./watches.ts"

export interface Where {
  readonly runtime: AppRuntime
  readonly viewer: Viewer
  readonly route: Route
  readonly org: OrgId
  readonly orgFrame: OrgFrame | undefined
  readonly projects: ReadonlyArray<ProjectRow> | undefined
  readonly project: ProjectRow | undefined
}

export function workspaceLabel(viewer: Viewer, org: OrgLink) {
  const name = org.name.trim()
  const same = viewer.orgs.filter((other) => other.id !== org.id && other.name.trim().toLowerCase() === name.toLowerCase())
  if (!same.length) return name
  const unique = org.slug && !same.some((other) => other.slug === org.slug)
  return `${name} · ${unique ? org.slug : org.id}`
}

export function activeWorkspace({ viewer, org, orgFrame }: Where): OrgLink {
  const entry = viewer.orgs.find((item) => item.id === org)
  const name = entry?.name.trim()
  return entry && name && name !== org ? entry : { id: org, name: orgFrame?.name.trim() || org }
}

export const workspaceName = (where: Where) => workspaceLabel(where.viewer, activeWorkspace(where))

export const studioThread = ({ route }: Where) => route.params.thread ?? route.query.get("thread") ?? undefined

// spec/review/index.md, "Story: Share a prototype with a client"; spec/hosting/index.md, "Story: Ship to production safely"
export function studioSelection(where: Where) {
  const query = where.route.query
  const thread = studioThread(where)
  const selected = ids.parse("ThreadId", thread)
  const revision = query.get("revision") ?? undefined
  const invalid = (thread !== undefined && !selected) || query.getAll("thread").length > 1 || query.getAll("revision").length > 1
  return { selected, revision, invalid }
}

interface StudioFocus {
  readonly request?: URLSearchParams
  readonly section?: string
  readonly story?: string
  readonly revision?: string
  readonly view?: "edit" | "review"
}

export function studioFocus({ route }: Where): StudioFocus {
  const section = route.place === "prd" ? route.params.section : route.query.get("section") ?? undefined
  return {
    section,
    request: route.place === "ship" && releasePin(route.query) !== undefined ? route.query : undefined,
    story: section ? route.query.get("story") ?? undefined : undefined,
    revision: route.query.get("revision") ?? undefined,
  }
}

export const to = {
  org: (org: OrgId) => href("/:org", { org }),
  home: (viewer: Viewer) => viewer.orgs.length ? "/signin?mode=in" : href("/start"),
  chat: (org: OrgId, project: string, thread?: string, query: Record<string, string | undefined> = {}) => href("/:org/:project/chat/:thread?", { org, project, thread }, query),
  web: (org: OrgId, project: string, query?: Parameters<typeof href>[2]) => href("/:org/:project/ship/:target?", { org, project, target: "web" }, query),
  waiting: (org: OrgId, row: WaitRow): string | undefined => {
    if (row.release) return to.web(org, row.release.project, releaseQuery(row.release))
    const ask = ids.parse("AskId", row.id)
    if (ask && ids.parse("OrgId", org)) return href("/approve/:ask", { ask }, { org })
    return row.project ? to.chat(org, row.project, ids.parse("ThreadId", row.id)) : undefined
  },
  settings: (org: OrgId, project: string, section?: string) => href("/:org/:project/settings/:section?", { org, project, section }),
  spine: (org: OrgId, project: string, place: (typeof spine)[number][0], thread?: string, focus: StudioFocus = {}) =>
    href(placePattern(place), { org, project, thread, section: place === "prd" ? focus.section : undefined }, place === "ship" && focus.request ? focus.request : {
      thread: place === "chat" || place === "build" ? undefined : thread,
      section: place === "design" || place === "build" || place === "chat" ? focus.section : undefined,
      story: place === "ship" ? undefined : focus.story,
      revision: place === "chat" || place === "prd" ? undefined : focus.revision,
      view: place === "design" ? focus.view ?? "edit" : undefined,
    }),
  orgPlace: (org: OrgId, place: "agents" | "billing" | "team") => href(`/:org/${place}` as "/:org/billing", { org }),
  account: () => href("/account/:section?"),
  staff: () => href("/staff/:section?"),
} as const

export function useStaffAccess({ runtime, viewer }: Pick<Where, "runtime" | "viewer">, retry = false) {
  const access = useLive(runtime, `staff/access/${viewer.id}/${retry}`, () => staffAccess(viewer.id))
  return access.kind === "value" && access.value === null ? { kind: "waiting" } as const : access
}

export function useSignOut({ runtime, viewer }: Pick<Where, "runtime" | "viewer">) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const leave = async () => {
    setBusy(true)
    const result = await attempt(runtime, signOut(viewer.id))
    if (result.kind === "failed") {
      setBusy(false)
      toast({ id: "sign-out-failed", title: "Could not sign out. Try again.", variant: "danger" })
      return
    }
    navigate("/signin?mode=in", { replace: true })
  }
  return { busy, leave }
}
