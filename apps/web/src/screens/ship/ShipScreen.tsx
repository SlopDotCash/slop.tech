// spec/hosting/index.md, "Story: Ship to production safely"; spec/builds/index.md, "Story: Build for every screen"; spec/builds/index.md, "Story: Try it on a device I don't own"
import { EmptyState, Label, Select, SelectOption, useToast } from "@repo/ui"
import type { ProjectId } from "@vc/kit"
import { useState } from "react"
import { navigate } from "../../location.ts"
import { attempt } from "../../run.ts"
import { may } from "../../shell/may.ts"
import { useFrame, valueOf } from "../../shell/watches.ts"
import { href } from "../../routes.ts"
import type { Where } from "../../shell/where.ts"
import { launchTool } from "../../transport.vibe"
import { shipOf, type ShipAct, targets } from "./frames.ts"
import { DeviceSessions } from "./NativeTarget.tsx"
import { PwaTarget, WebTarget } from "./WebTarget.tsx"

export function ShipScreen({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const projectId = (where.route.params.project ?? "") as ProjectId
  const role = where.orgFrame?.role
  const canBuild = may(role, "build")
  const canApprove = may(role, "approve")
  const [target, name] = targets.find(([id]) => id === where.route.params.target) ?? targets[0]
  const live = useFrame(where.runtime, projectId && target === "web" ? shipOf(where.org, projectId) : undefined, "missing")
  const frame = valueOf(live)
  const [pending, setPending] = useState<ReadonlyArray<{ target: string; session?: string }>>([])
  const stopping = (session: string) => pending.some((item) => item.target === target && item.session === session)

  const act: ShipAct = {
    busy: pending.length > 0,
    run: async (tool, input, message) => {
      const session = tool === "builds_endRun" && typeof input.session === "string" ? input.session : undefined
      if (session && stopping(session)) return false
      const request = { target, session }
      setPending((current) => [...current, request])
      const outcome = await attempt(where.runtime, launchTool(where.viewer.id, tool, { org: where.org, project: projectId, ...input }))
      setPending((current) => current.filter((item) => item !== request))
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

  if (!projectId) return <EmptyState title="Choose a project to publish." />
  const project = { org: where.org, project: projectId }
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="flex w-fit items-center gap-3" data-story='spec/hosting/index.md, "Story: Ship to production safely"'>
        <Label htmlFor="ship-target">Destination</Label>
        <Select id="ship-target" value={target} onValueChange={(next) => navigate(href("/:org/:project/ship/:target?", { ...project, target: next }, where.route.query))}>
          {targets.map(([id, label]) => <SelectOption key={id} value={id}>{label}</SelectOption>)}
        </Select>
      </div>
      <div key={JSON.stringify([where.viewer.id, where.org, projectId, target])} className="flex flex-col gap-8">
        {target === "web" ? <WebTarget where={where} project={project} web={frame?.web} act={act} canApprove={canApprove} canBuild={canBuild} />
          : target === "pwa" ? <PwaTarget where={where} project={projectId} canBuild={canBuild} />
          : !canBuild ? <EmptyState title="Build access is required to manage this platform." /> : null}
        {canBuild ? <DeviceSessions where={where} name={name} project={project} target={target} act={act} stopping={stopping} /> : null}
      </div>
    </div>
  )
}
