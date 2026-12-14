// spec/hosting/index.md, "Story: Ship to production safely"; spec/builds/index.md, "Story: Build for every screen"; spec/builds/index.md, "Story: Try it on a device I don't own"
import { EmptyState, Tabs, TabsContent, TabsList, TabsTrigger, useToast } from "@repo/ui"
import type { ProjectId } from "@vc/kit"
import { useState } from "react"
import { navigate } from "../../location.ts"
import { attempt } from "../../run.ts"
import { may } from "../../shell/may.ts"
import { useFrame, valueOf } from "../../shell/watches.ts"
import { href } from "../../routes.ts"
import { studioFocus, studioThread, type Where } from "../../shell/where.ts"
import { launchTool } from "../../transport.vibe"
import { isTarget, shipOf, type ShipAct, targets, type TargetId } from "./frames.ts"
import { DeviceSessions } from "./NativeTarget.tsx"
import { PwaTarget, WebTarget } from "./WebTarget.tsx"

export function ShipScreen({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const projectId = (where.route.params.project ?? "") as ProjectId
  const role = where.orgFrame?.role
  const canBuild = may(role, "build")
  const canApprove = may(role, "approve")
  const target: TargetId = isTarget(where.route.params.target) ? where.route.params.target : "web"
  const { request, revision } = studioFocus(where)
  const focus = request ?? { thread: studioThread(where), revision }
  const live = useFrame(where.runtime, projectId && target === "web" ? shipOf(where.org, projectId) : undefined, "missing")
  const frame = valueOf(live)
  const [busy, setBusy] = useState(false)

  const act: ShipAct = {
    busy,
    run: async (tool, input, message) => {
      setBusy(true)
      const outcome = await attempt(where.runtime, launchTool(where.viewer.id, tool, { org: where.org, project: projectId, ...input }))
      setBusy(false)
      if (outcome.kind === "failed" || outcome.value.kind === "refused") {
        const needsPasskey = outcome.kind === "ok" && outcome.value.kind === "refused" && outcome.value.why.kind === "NeedsBrowser"
        const message = outcome.kind === "ok" && outcome.value.kind === "refused" && outcome.value.why.kind === "NotAnInput" ? outcome.value.why.issues : "That did not go through"
        toast({ title: needsPasskey ? "Approve with your passkey to continue" : message, variant: needsPasskey ? "warning" : "danger" })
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
    if (target !== "pwa") return canBuild ? null : <EmptyState title="Build access is required to manage this platform." />
    return projectId
      ? <PwaTarget key={JSON.stringify([where.viewer.id, where.org, projectId])} where={where} project={projectId} canBuild={canBuild} />
      : <EmptyState title="Choose a project to build an installable web app." />
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <Tabs className="gap-8" value={target} onValueChange={(next) => navigate(href("/:org/:project/ship/:target?", { org: where.org, project: projectId, target: next }, focus))}>
        <TabsList aria-label="Destinations">
          {targets.map(([id, label]) => <TabsTrigger key={id} value={id}>{label}</TabsTrigger>)}
        </TabsList>
        {targets.map(([id]) => (
          <TabsContent key={id} value={id} className="flex flex-col gap-8">
            {id === target ? body() : null}
            {id === target && canBuild && projectId ? <DeviceSessions where={where} name={name} project={{ org: where.org, project: projectId }} target={target} act={act} /> : null}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  )
}
