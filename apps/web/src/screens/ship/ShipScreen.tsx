// spec/hosting/index.md, "Story: Ship to production safely"; spec/builds/index.md, "Story: Build for every screen"; spec/builds/index.md, "Story: Try it on a device I don't own"
import { EmptyState, Tabs, TabsList, TabsTrigger, useToast } from "@repo/ui"
import type { ProjectId } from "@vc/kit"
import { useState } from "react"
import { navigate } from "../../location.ts"
import { attempt } from "../../run.ts"
import { may } from "../../shell/may.ts"
import { useFrame, valueOf } from "../../shell/watches.ts"
import { to, type Where } from "../../shell/where.ts"
import { callTool } from "../../transport.vibe"
import { emptyTarget, isTarget, type SessionRow, shipOf, type ShipAct, targets, type TargetId } from "./frames.ts"
import { DeviceSessions, NativeTarget } from "./NativeTarget.tsx"
import { PwaTarget, WebTarget } from "./WebTarget.tsx"

const deviceFor: Readonly<Record<TargetId, SessionRow["device"]>> = {
  web: "browser",
  pwa: "browser",
  ios: "ios",
  android: "android",
  macos: "desktop",
  windows: "desktop",
}

export function ShipScreen({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const projectId = (where.route.params.project ?? "") as ProjectId
  const role = where.orgFrame?.role
  const canBuild = may(role, "build")
  const canApprove = may(role, "approve")
  const live = useFrame(where.runtime, projectId ? shipOf(where.org, projectId) : undefined, "missing")
  const frame = valueOf(live)
  const [busy, setBusy] = useState(false)
  const target: TargetId = isTarget(where.route.params.target) ? where.route.params.target : "web"

  const act: ShipAct = {
    busy,
    run: async (tool, input, message) => {
      setBusy(true)
      const outcome = await attempt(where.runtime, callTool(tool, { org: where.org, project: projectId, ...input }))
      setBusy(false)
      if (outcome.kind === "failed" || outcome.value.kind === "refused") {
        const needsPasskey = outcome.kind === "ok" && outcome.value.kind === "refused" && outcome.value.why.kind === "NeedsBrowser"
        toast({ title: needsPasskey ? "Approve with your passkey to continue" : "That did not go through", variant: needsPasskey ? "warning" : "danger" })
        return false
      }
      toast({ title: message, variant: "success" })
      return true
    },
  }

  const name = targets.find(([id]) => id === target)?.[1] ?? "Web"
  const body = () => {
    if (target === "web") return projectId
      ? <WebTarget where={where} project={{ org: where.org, project: projectId }} web={frame?.web} act={act} canApprove={canApprove} canBuild={canBuild} />
      : <EmptyState title="Shipping is not set up for this project yet." />
    if (live.kind === "waiting") return <EmptyState title="Loading shipping" />
    if (!frame) return <EmptyState title="Shipping is not set up for this project yet." />
    if (target === "pwa") return <PwaTarget pwa={frame.pwa} act={act} canBuild={canBuild} />
    const native = frame.targets.find((t) => t.id === target) ?? emptyTarget(target)
    return <NativeTarget frame={native} name={name} act={act} canBuild={canBuild} canApprove={canApprove} />
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <Tabs value={target} onValueChange={(next) => navigate(`${to.spine(where.org, projectId, "ship")}/${next}`)}>
        <TabsList aria-label="Destinations">
          {targets.map(([id, label]) => <TabsTrigger key={id} value={id}>{label}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      {body()}
      {frame ? <DeviceSessions device={deviceFor[target]} sessions={frame.sessions} act={act} canBuild={canBuild} /> : null}
    </div>
  )
}
