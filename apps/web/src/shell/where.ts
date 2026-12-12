import type { OrgId, ProjectId } from "@vc/kit"
import type { OrgFrame, ProjectRow } from "../frames.vibe"
import { href, placePattern, type Route, type spine } from "../routes.ts"
import type { Viewer } from "../session.vibe"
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

export const studioThread = ({ route }: Where) => route.params.thread ?? route.query.get("thread") ?? undefined

export const to = {
  org: (org: OrgId) => href("/:org", { org }),
  home: (viewer: Viewer) => (viewer.orgs[0] === undefined ? href("/start") : href("/:org", { org: viewer.orgs[0].id })),
  chat: (org: OrgId, project: string, thread?: string, query: Record<string, string | undefined> = {}) => href("/:org/:project/chat/:thread?", { org, project, thread }, query),
  settings: (org: OrgId, project: string, section?: string) => href("/:org/:project/settings/:section?", { org, project, section }),
  spine: (org: OrgId, project: string, place: (typeof spine)[number][0], thread?: string) => href(placePattern(place), { org, project, thread }, { thread: place === "chat" || place === "build" ? undefined : thread }),
  orgPlace: (org: OrgId, place: "agents" | "billing" | "team") => href(`/:org/${place}` as "/:org/billing", { org }),
  account: () => href("/account/:section?"),
  staff: () => href("/staff/:section?"),
} as const

export const projectIdOf = (route: Route) => route.params.project as ProjectId | undefined
