// spec/projects/index.md, "Story: Keep my work mine"; spec/chat/index.md, "Story: Talk to one chat per project"
import { Alert, Badge, Button, Card, CardTitle, Select, SelectOption } from "@repo/ui"
import { ExportReceipt, ids, type IdemKey, type ProjectId, type SourceComparison, type SourceHistory, type SourceRecovery, type SourceRequest } from "@vc/kit"
import { Schema } from "effect"
import { useState } from "react"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { attempt } from "../../run.ts"
import { to, type Where } from "../../shell/where.ts"
import { launchTool, readSource } from "../../transport.vibe"
import { watchHosting } from "../ship/release.vibe"

interface SourceProps {
  readonly where: Where
  readonly project: ProjectId
  readonly canBuild: boolean
  readonly thread?: { readonly branch: string; readonly sha: string }
}

interface Comparison {
  readonly recovery: SourceRecovery
  readonly change: typeof SourceComparison.Type
  readonly idem: IdemKey
  readonly thread: string
}

type ExportScope = "source" | "complete"
interface ExportRequest {
  readonly scope: ExportScope
  readonly revision: string | undefined
  readonly idem: IdemKey
}

type ExportState =
  | { readonly kind: "preparing"; readonly request: ExportRequest }
  | { readonly kind: "retry"; readonly request: ExportRequest; readonly error: string }
  | { readonly kind: "failed"; readonly error: string }
  | { readonly kind: "ready"; readonly receipt: typeof ExportReceipt.Type }

function ExportPanel({ where, project, selected }: Pick<SourceProps, "where" | "project"> & { readonly selected?: string }) {
  const { org } = where
  const live = useLive(where.runtime, `hosting/${where.viewer.id}/${org}/${project}`, () => watchHosting(where.viewer.id, { org, project }))
  const production = live.kind === "value" ? live.value?.release?.production : undefined
  const current = selected ?? production?.sha
  const [state, setState] = useState<ExportState>()
  const busy = state?.kind === "preparing"
  const receipt = state?.kind === "ready" ? state.receipt : undefined
  const revision = state && "request" in state ? state.request.revision : receipt?.sha ?? current
  const expired = "The download expired. Prepare a new copy."
  const prepare = async (scope: ExportScope) => {
    const request = state?.kind === "retry" && state.request.scope === scope
      ? state.request
      : { scope, revision: current, idem: ids.make("IdemKey") }
    setState({ kind: "preparing", request })
    const response = await attempt(where.runtime, launchTool(where.viewer.id, "projects_exportProject", { org, project, selected: request.revision, scope }, request.idem))
    const reply = response.kind === "ok" ? response.value : undefined
    if (reply?.kind === "done" && Schema.is(ExportReceipt)(reply.value) && (!request.revision || request.revision === reply.value.sha)) {
      setState(Date.now() >= reply.value.expires ? { kind: "failed", error: expired } : { kind: "ready", receipt: reply.value })
      return
    }
    const issue = reply?.kind === "refused" && reply.why.kind === "NotAnInput" ? reply.why : undefined
    const error = issue?.issues ?? "Could not verify the export. Retry when Git is available."
    setState(reply?.kind !== "refused" || issue?.retryable === true
      ? { kind: "retry", request, error }
      : { kind: "failed", error })
  }
  return (
    <Card className="gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>Export a copy</CardTitle>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void prepare("source")}>Export source</Button>
          {where.orgFrame?.role === "Owner" ? (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void prepare("complete")}>Export complete project</Button>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        <Badge>Selected · {revision?.slice(0, 12) ?? "Latest pushed revision"}</Badge>
        {production ? <Badge>{production.status === "live" ? "Live" : "Stopped"} · {production.sha.slice(0, 12)}</Badge> : null}
      </div>
      <p className="text-sm text-muted-foreground">
        Source includes the selected files and every pushed branch and tag. Push pending work first. Keep the archive private.
        Owners can also export deployment files and production data. Static sites have no managed data.
        Missing snapshots block the complete export. Managed secrets appear by name only.
      </p>
      {busy ? <span role="status">Preparing archive…</span> : null}
      {state && "error" in state ? <Alert variant="warn">{state.error}</Alert> : null}
      {receipt ? (
        <div className="flex min-w-0 flex-col gap-2 text-sm">
          <Button variant="outline" className="max-w-full self-start" asChild>
            <a download={receipt.filename} href={receipt.href} onClick={(event) => {
              if (Date.now() >= receipt.expires) {
                event.preventDefault()
                setState({ kind: "failed", error: expired })
              }
            }}>
              <span className="truncate">Download {receipt.filename}</span>
            </a>
          </Button>
          <p>{receipt.sha.slice(0, 12)} · {receipt.size.toLocaleString()} bytes · Expires {new Date(receipt.expires).toLocaleTimeString()}</p>
          <p className="break-all font-mono text-xs text-muted-foreground">SHA-256 {receipt.digest}</p>
        </div>
      ) : null}
    </Card>
  )
}

export function SourceHistoryPanel({ where, project, canBuild, thread }: SourceProps) {
  const [history, setHistory] = useState<typeof SourceHistory.Type>()
  const [comparison, setComparison] = useState<Comparison>()
  const [selected, setSelected] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const load = async (request: SourceRequest) => {
    const response = await attempt(where.runtime, readSource(where.viewer.id, where.org, project, request))
    if (response.kind === "ok") return response.value
    setError(response.error ?? "Could not read project history. Try again.")
    return undefined
  }
  const compare = async (page: typeof SourceHistory.Type, commit: string, action: SourceRecovery["action"]) => {
    setBusy(true)
    setComparison(undefined)
    setError(undefined)
    const selection = { branch: page.branch, head: page.head, selected: commit, action }
    const result = await load({ kind: "compare", ...selection })
    if (result?.kind === "compare") setComparison({ recovery: { ...selection, tree: result.tree }, change: result, idem: ids.make("IdemKey"), thread: ids.make("ThreadId") })
    setBusy(false)
  }
  const open = async (branch?: string, start?: number) => {
    setBusy(true)
    setError(undefined)
    setComparison(undefined)
    const result = await load({ kind: "history", branch, start, head: start ? history?.head : undefined })
    if (result?.kind === "history") {
      setHistory(result)
      if (thread) await compare(result, thread.sha, "undo")
    }
    setBusy(false)
  }
  const recover = async ({ recovery, idem, thread: newThread }: Comparison) => {
    setBusy(true)
    setError(undefined)
    const prompt = (recovery.action === "undo" ? "Undo " : "Restore ") + recovery.selected.slice(0, 12) + " on " + recovery.branch
    const response = await attempt(where.runtime, launchTool(where.viewer.id, "chat_startThread", {
      org: where.org, project, thread: newThread, mode: "Build", prompt, recovery,
    }, idem))
    setBusy(false)
    if (response.kind === "ok" && response.value.kind === "done") {
      navigate(to.chat(where.org, project, newThread))
    } else {
      setError("Could not confirm the recovery thread. Retry this comparison to check the same request.")
    }
  }
  return (
    <>
      <Card className="min-w-0 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>{thread ? `Commit ${thread.sha.slice(0, 12)}` : "History"}</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            {thread && canBuild ? <Button size="sm" variant="ghost" aria-expanded={!!selected} onClick={() => setSelected(selected ? undefined : thread.sha)}>
              {selected ? "Hide export" : "Export this revision"}
            </Button> : null}
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void open(thread?.branch ?? history?.branch)}>
              {busy ? "Working…" : thread ? "Undo this change" : history ? "Refresh history" : "View history"}
            </Button>
          </div>
        </div>
        {error ? <Alert variant="warn">{error}</Alert> : null}
        {comparison ? (
          <div className="flex min-w-0 flex-col gap-3">
            <p className="break-words text-sm">
              {comparison.recovery.action === "undo" ? "Reverse only" : "Replace all files with"} {comparison.recovery.selected.slice(0, 12)}
              {" on "}{comparison.recovery.branch} at {comparison.recovery.head.slice(0, 12)}.
              {" "}Resulting tree <code className="break-all">{comparison.change.tree}</code>. This opens a new review thread. Your live app and database stay unchanged.
            </p>
            <pre className="max-h-80 overflow-auto rounded-md bg-muted p-3 font-mono text-xs">{comparison.change.stats + "\n" + comparison.change.diff}</pre>
            {comparison.change.truncated ? <Alert variant="warn">Large diff. Inspect the remaining lines in a clone before continuing.</Alert> : null}
            <div className="flex flex-wrap gap-2">
              {canBuild ? <Button size="sm" disabled={busy} onClick={() => void recover(comparison)}>
                {comparison.recovery.action === "undo" ? "Undo in a new thread" : "Restore as a new change"}
              </Button> : null}
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setComparison(undefined)}>Cancel</Button>
            </div>
          </div>
        ) : history && !thread ? (
          <>
            <Select aria-label="Branch" value={history.branch} disabled={busy} onValueChange={(branch) => void open(branch)}>
              {history.branches.map((branch) => <SelectOption key={branch} value={branch}>{branch}</SelectOption>)}
            </Select>
            <ol className="max-h-96 divide-y divide-border overflow-y-auto">
              {history.commits.map((commit) => (
                <li key={commit.sha} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium">{commit.message || commit.sha.slice(0, 12)}</p>
                    <p className="break-all text-xs text-muted-foreground">{commit.sha} · {commit.author} · {new Date(commit.date).toLocaleString()}</p>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {commit.sha !== history.head ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void compare(history, commit.sha, "restore")}>Compare</Button> : <Badge>Current</Badge>}
                    {canBuild ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => void compare(history, commit.sha, "undo")}>Undo</Button> : null}
                    {canBuild ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => setSelected(selected === commit.sha ? undefined : commit.sha)}>{selected === commit.sha ? "Use default" : "Select for export"}</Button> : null}
                  </div>
                </li>
              ))}
            </ol>
            {history.next ? <Button variant="outline" disabled={busy} onClick={() => void open(history.branch, history.next)}>Older commits</Button> : null}
          </>
        ) : null}
      </Card>
      {canBuild && (!thread || selected) ? <ExportPanel key={`${where.viewer.id}/${where.org}/${project}/${selected ?? "default"}/${where.orgFrame?.role}`}
        where={where} project={project} selected={selected} /> : null}
    </>
  )
}
