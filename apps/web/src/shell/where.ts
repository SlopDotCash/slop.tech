// spec/identity/index.md, "Story: Sign in and stay signed in"
import { useToast } from "@repo/ui"
import type { OrgId, ProjectId } from "@vc/kit"
import { useState } from "react"
import type { OrgFrame, ProjectRow } from "../frames.vibe"
import { useLive } from "../live.ts"
import { navigate } from "../location.ts"
import { href, type Route } from "../routes.ts"
import { attempt } from "../run.ts"
import { signOut, staffAccess, type Viewer } from "../session.vibe"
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

export const to = {
  org: (org: OrgId) => href("/:org", { org }),
  home: (viewer: Viewer) => (viewer.orgs[0] === undefined ? href("/start") : href("/:org", { org: viewer.orgs[0].id })),
  chat: (org: OrgId, project: string, thread?: string, query: Record<string, string | undefined> = {}) => href("/:org/:project/chat/:thread?", { org, project, thread }, query),
  settings: (org: OrgId, project: string, section?: string) => href("/:org/:project/settings/:section?", { org, project, section }),
  spine: (org: OrgId, project: string, place: "chat" | "prd" | "design" | "ship") => href(`/:org/:project/${place}` as "/:org/:project/design", { org, project }),
  orgPlace: (org: OrgId, place: "agents" | "billing" | "team") => href(`/:org/${place}` as "/:org/billing", { org }),
  account: () => href("/account/:section?"),
  staff: () => href("/staff/:section?"),
} as const

export const projectIdOf = (route: Route) => route.params.project as ProjectId | undefined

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
