// spec/hosting/index.md, "Story: Ship to production safely"; spec/approvals/index.md, "Story: Step up for anything risky"; spec/identity/index.md, "A person without a passkey adds one when a step asks for it, and the step goes on"
import { Badge, Button, Card, useToast } from "@repo/ui"
import { type AskId, ids, type IdemKey } from "@vc/kit"
import { useState } from "react"
import { Link } from "../../Link.tsx"
import { attempt } from "../../run.ts"
import { hasPasskey, registerPasskey, verifyStepUp } from "../../session.vibe"
import { to, type Where } from "../../shell/where.ts"
import { secureUrl } from "./frames.ts"
import { releaseAsk, releaseCommand, type HostingRelease, type ReleaseAction, type ReleaseCandidate, type ReleaseProject, sameRelease } from "./release.vibe"

interface ApprovalPrompt {
  readonly kind: "enroll" | "assert"
  readonly candidate: ReleaseCandidate
  readonly ask: AskId
  readonly idem: IdemKey
}

export function ProductionRelease({ where, project, canBuild, canApprove, release, loading, awaitingMain }: {
  readonly where: Where
  readonly project: ReleaseProject
  readonly canBuild: boolean
  readonly canApprove: boolean
  readonly release?: HostingRelease
  readonly loading: boolean
  readonly awaitingMain: boolean
}) {
  const { toast } = useToast()
  const production = release?.production
  const url = secureUrl(production?.url)
  const offered = release?.candidate
  const candidate = offered && !sameRelease(production, offered) ? offered : undefined
  const status = candidate && sameRelease(release?.approval, candidate) ? release?.approval?.status : undefined
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<ApprovalPrompt>()
  const prompt = candidate && pending && sameRelease(pending.candidate, candidate) && status === "requested" ? pending : undefined

  const command = async (action: ReleaseAction, exact: ReleaseCandidate, idem: IdemKey, ask?: AskId) => {
    const outcome = await attempt(where.runtime, releaseCommand(project, exact, action, idem, ask))
    if (outcome.kind === "ok" && outcome.value.kind === "done") {
      setPending(undefined)
      return
    }
    if (action === "approve" && outcome.kind === "ok" && outcome.value.kind === "refused" && outcome.value.why.kind === "NeedsBrowser") {
      const challenge = releaseAsk(outcome.value.why.url)
      if (challenge !== undefined) {
        const held = await attempt(where.runtime, hasPasskey())
        if (held.kind === "ok") {
          setPending({ kind: held.value ? "assert" : "enroll", candidate: exact, idem, ask: challenge })
          return
        }
      }
    }
    setPending(undefined)
    toast({ title: "Release action did not go through", variant: "danger" })
  }

  const submit = async (action: ReleaseAction, exact: ReleaseCandidate) => {
    setBusy(true)
    await command(action, exact, ids.make("IdemKey"))
    setBusy(false)
  }

  const approve = async (step: ApprovalPrompt) => {
    setBusy(true)
    if (step.kind === "enroll") {
      const outcome = await attempt(where.runtime, registerPasskey())
      if (outcome.kind === "ok") setPending({ ...step, kind: "assert" })
      else toast({ title: outcome.error?.reason ?? "Could not add the passkey", variant: "danger" })
    } else {
      const outcome = await attempt(where.runtime, verifyStepUp({ ask: step.ask, person: where.viewer.id }))
      if (outcome.kind === "ok") await command("approve", step.candidate, step.idem, step.ask)
      else toast({ title: outcome.error?.reason ?? "Passkey verification failed", variant: "danger" })
    }
    setBusy(false)
  }

  return (
    <Card aria-label="Production" className="gap-3">
      {production && url ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <a href={url.href} target="_blank" rel="noopener noreferrer" className="truncate font-mono text-lg font-medium text-foreground">{url.host}{url.pathname === "/" ? "" : url.pathname}</a>
          <Badge variant={production.status === "live" ? "success" : "danger"} dot>{production.status === "live" ? `v${production.version} live` : "Production stopped"}</Badge>
        </div>
      ) : awaitingMain ? (
        <div className="flex flex-col items-start gap-2">
          <h2 className="text-lg font-medium">No release yet</h2>
          <p className="text-sm text-muted-foreground">Merge a change into main. When its checks pass, you can request production approval here.</p>
          {canBuild ? <Button asChild size="sm" variant="outline"><Link to={to.chat(project.org, project.project)}>Open project chat</Link></Button> : null}
        </div>
      ) : <span className="text-lg font-medium">{loading ? "Loading production" : release === undefined ? "Production publishing is unavailable" : "Not live yet"}</span>}
      {candidate ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="break-all font-mono text-sm">v{candidate.version} · {candidate.sha}</span>
          {status === "publishing" ? <span role="status">Publishing</span> : null}
          {status === "approved" && canApprove ? <Button disabled={busy} onClick={() => void submit("promote", candidate)}>Deploy to production</Button> : null}
          {status === "requested" && !canApprove ? <span role="status">Awaiting approval</span> : null}
          {status === "requested" && canApprove ? (
            <Button disabled={busy} onClick={() => void (prompt ? approve(prompt) : submit("approve", candidate))}>
              {prompt?.kind === "enroll" ? "Add a passkey" : prompt ? "Approve with passkey" : "Approve release"}
            </Button>
          ) : null}
          {(status === undefined || status === "failed") && canBuild ? (
            <Button disabled={busy} variant="outline" onClick={() => void submit("requestApproval", candidate)}>{status === "failed" ? "Request approval again" : "Request production approval"}</Button>
          ) : null}
        </div>
      ) : null}
    </Card>
  )
}
