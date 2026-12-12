// spec/hosting/index.md, "Story: Ship to production safely"; spec/approvals/index.md, "Story: Step up for anything risky"; spec/identity/index.md, "A person without a passkey adds one when a step asks for it, and the step goes on"
import { Alert, Badge, Button, Card, useToast } from "@repo/ui"
import { type AskId, ids, type IdemKey, threadNumberOf } from "@vc/kit"
import { useState } from "react"
import { DocumentText } from "../../DocumentText.tsx"
import { type HostingCellFrame, normalizePreviewUrl } from "../../frames.vibe"
import { Link } from "../../Link.tsx"
import { replyFailureMessage, rootThreadId } from "../../projects.ts"
import { useFrame, valueOf } from "../../shell/watches.ts"
import { chatOf, remainingWork } from "../chat/chatFrames.ts"
import { attempt } from "../../run.ts"
import { hasPasskey, registerPasskey, verifyStepUp } from "../../session.vibe"
import { studioThread, to, type Where } from "../../shell/where.ts"
import { secureUrl } from "./frames.ts"
import { refreshHosting, releaseAsk, releaseCommand, type HostingRelease, type ReleaseAction, type ReleaseCandidate, type ReleaseProject, sameRelease } from "./release.vibe"

interface ApprovalPrompt {
  readonly kind: "enroll" | "assert"
  readonly candidate: ReleaseCandidate
  readonly ask: AskId
  readonly idem: IdemKey
}

export function ProductionRelease({ where, project, canBuild, canApprove, release, previews, loading, awaitingMain }: {
  readonly where: Where
  readonly project: ReleaseProject
  readonly canBuild: boolean
  readonly canApprove: boolean
  readonly release?: HostingRelease
  readonly previews: HostingCellFrame["previews"]
  readonly loading: boolean
  readonly awaitingMain: boolean
}) {
  const { toast } = useToast()
  const production = release?.production
  const url = secureUrl(production?.url)
  const query = where.route.query
  const selection = studioThread(where)
  const selected = ids.parse("ThreadId", selection)
  const revision = query.get("revision")
  const invalid = (selection !== undefined && !selected) || query.getAll("thread").length > 1 || query.getAll("revision").length > 1
  const sha = revision ?? release?.candidate?.sha ?? production?.sha
  const matches = previews.filter((row) => row.sha === sha && row.threadId && (!selected || row.threadId === selected)
    && row.thread === threadNumberOf(row.threadId))
  const record = matches.length === 1 ? matches[0] : undefined
  const inferred = ids.parse("ThreadId", record?.threadId)
  const thread = selected ?? inferred ?? ids.parse("ThreadId", rootThreadId(project.project))
  const watch = canBuild && !invalid && thread ? chatOf(project.org, project.project, thread) : undefined
  const report = useFrame(where.runtime, watch, "missing")
  const active = valueOf(report)?.threads.find((t) => t.id === thread)
  const build = active?.merged ? active.buildState : undefined
  const intended = revision ?? (selected ? build?.sha : undefined)
  const resolving = watch && report.kind === "waiting"
  const unmerged = selected && active && !active.merged
  const unavailable = invalid || (selected && (!build?.sha || build.sha !== intended))
    || (intended !== undefined && intended !== release?.candidate?.sha && intended !== production?.sha)
  const focused = resolving || unavailable ? undefined : intended === production?.sha && intended !== undefined ? production : release?.candidate ?? production
  const candidate = focused === release?.candidate ? release?.candidate : undefined
  const status = candidate ? release?.approval?.status : undefined
  const reviewed = build?.sha && build.sha === focused?.sha ? build : undefined
  const preview = candidate && inferred && record?.state === "Live"
    ? normalizePreviewUrl(record.previewUrl, candidate.sha, window.location.hostname) : undefined
  const listing = reviewed?.listing
  const outstanding = remainingWork(reviewed?.requirements)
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
    refreshHosting(project)
    const fallback = "Release action did not go through"
    toast({ title: replyFailureMessage(outcome, fallback) ?? fallback, variant: "danger" })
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
      else {
        refreshHosting(project)
        toast({ title: outcome.error?.reason ?? "Passkey verification failed", variant: "danger" })
      }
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
          <p className="text-sm text-muted-foreground">Once main passes its checks, you can request production approval here.</p>
          {canBuild ? <Button asChild size="sm" variant="outline"><Link to={to.chat(project.org, project.project)}>Open project chat</Link></Button> : null}
        </div>
      ) : <span className="text-lg font-medium">{loading ? "Loading production" : release === undefined ? "Production publishing is unavailable" : "Not live yet"}</span>}
      {unavailable && !resolving && !loading ? (
        <p role="status" className="text-sm text-muted-foreground">
          {unmerged ? <>This thread hasn’t reached main. <Link to={to.spine(project.org, project.project, "build", selected)}>Review build</Link></>
            : <>This link doesn’t match a checked release. <Link to={to.spine(project.org, project.project, "ship")}>Review current release</Link></>}
        </p>
      ) : null}
      {candidate ? (
        <section aria-label="Checked release" className="flex flex-col gap-2 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-medium">Review v{candidate.version}</h2>
            <Badge variant="success" dot>Main checks passed</Badge>
          </div>
          <span className="break-all font-mono text-xs text-muted-foreground">{candidate.sha}</span>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {preview ? <Button asChild size="sm" variant="outline"><a href={preview} target="_blank" rel="noopener noreferrer">Review preview ↗</a></Button>
              : <span className="text-muted-foreground">No live preview for this commit.</span>}
            {reviewed ? <Link className="font-medium text-primary" to={to.spine(project.org, project.project, "build", thread)}>View checks</Link> : null}
          </div>
        </section>
      ) : null}
      {outstanding ? (
        <Alert variant="warn">
          <Link to={to.spine(project.org, project.project, "prd", thread)}>Remaining work in Plan</Link>
          <DocumentText body={outstanding} />
        </Alert>
      ) : null}
      {listing ? (
        <section aria-label="Search and sharing" className="my-2 flex flex-col gap-2 border-y border-border py-5">
          <h3 className="text-sm font-medium text-muted-foreground">Search and sharing</h3>
          <strong className="text-xl tracking-tight">{listing.title}</strong>
          <p className="text-pretty">{listing.description}</p>
          <span className="text-sm text-muted-foreground">{listing.image ? <a href={listing.image} target="_blank" rel="noreferrer">View share image ↗</a> : "No share image"}</span>
          <Link
            className="self-start text-sm font-medium text-primary"
            to={to.chat(project.org, project.project, thread)}
            kept={{ prompt: `Keep the app unchanged. Update its search and sharing metadata. Title: ${listing.title}\nDescription: ${listing.description}\nShare image: ${listing.image ?? ""}` }}
          >
            Edit in Chat
          </Link>
        </section>
      ) : candidate ? <p className="text-sm text-muted-foreground">Search and sharing details are unavailable for this commit.</p> : null}
      {candidate ? (
        <div className="flex flex-wrap items-center gap-3">
          {status === "publishing" ? <span role="status">Publishing</span> : null}
          {status === "approved" && canApprove ? <Button disabled={busy} onClick={() => void submit("promote", candidate)}>Deploy to production</Button> : null}
          {status === "approved" && !canApprove ? <span role="status">Approved · awaiting deployment</span> : null}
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
