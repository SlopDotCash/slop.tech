// spec/projects/index.md, "Story: Keep my work mine"; spec/chat/index.md, "Story: Talk to one chat per project"
import { Alert, Badge, Button, Card, CardTitle, Select, SelectOption } from "@repo/ui"
import { ExportReceipt, ids, SourceRevisionSchema, SourceSelection, type IdemKey, type ProjectId, type SourceComparison, type SourceHistory, type SourceRecovery, type SourceRequest, type ThreadId } from "@vc/kit"
import { Option, Schema } from "effect"
import { useState } from "react"
import { Icon } from "../../Icon.tsx"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { attempt } from "../../run.ts"
import { draftStorage } from "../../shell/browser.ts"
import { to, type Where } from "../../shell/where.ts"
import { launchTool, readSource } from "../../transport.vibe"
import { watchHosting } from "../ship/release.vibe"

type BranchHead = Pick<SourceRecovery, "branch" | "head">
const validSelection = Schema.is(SourceSelection)

interface SourceProps {
  readonly where: Where
  readonly project: ProjectId
  readonly canBuild: boolean
  readonly thread?: BranchHead & { readonly sha: string }
}

interface Comparison {
  readonly recovery: SourceRecovery
  readonly change: typeof SourceComparison.Type
  readonly idem: IdemKey
  readonly thread: ThreadId
}

type ExportScope = "source" | "complete"
interface ExportRequest {
  readonly scope: ExportScope
  readonly revision: string | undefined
  readonly idem: IdemKey
  readonly expires: number
}

const exportRecord = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({
  revision: Schema.optional(SourceRevisionSchema.fields.sha), idem: Schema.String, expires: Schema.Int,
})))
const requestLifetime = 24 * 60 * 60 * 1000

function previousExport(key: string, scope: ExportScope, selected?: string): ExportRequest | undefined {
  try {
    const saved = Option.getOrUndefined(exportRecord(draftStorage().getItem(key + scope)))
    const idem = ids.parse("IdemKey", saved?.idem)
    if (!saved || !idem || saved.expires <= Date.now() || saved.expires > Date.now() + requestLifetime) return
    if (selected && saved.revision !== selected) return
    return { scope, revision: saved.revision, idem, expires: saved.expires }
  } catch {
    return undefined
  }
}

function rememberExport(key: string, request: ExportRequest, expires?: number) {
  try {
    const store = draftStorage()
    const name = key + request.scope
    if (expires !== undefined && Option.getOrUndefined(exportRecord(store.getItem(name)))?.idem !== request.idem) return
    if (expires === 0) store.removeItem(name)
    else store.setItem(name, JSON.stringify({ revision: request.revision, idem: request.idem, expires: expires ?? request.expires }))
  } catch {
    return
  }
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
  const key = `slop.export/${where.viewer.id}/${org}/${project}/${selected ?? "default"}/`
  const [pending, setPending] = useState(() => ({
    source: previousExport(key, "source", selected),
    complete: where.orgFrame?.role === "Owner" ? previousExport(key, "complete", selected) : undefined,
  }))
  const [state, setState] = useState<ExportState>()
  const busy = state?.kind === "preparing"
  const receipt = state?.kind === "ready" ? state.receipt : undefined
  const revision = state && "request" in state ? state.request.revision : receipt?.sha ?? current
  const expired = "The download expired. Prepare a new copy."
  const prepare = async (scope: ExportScope) => {
    const request = pending[scope] ?? { scope, revision: current, idem: ids.make("IdemKey"), expires: Date.now() + requestLifetime }
    const finish = (expires = 0) => {
      rememberExport(key, request, expires)
      setPending((prior) => ({ ...prior, [scope]: undefined }))
    }
    if (request.expires <= Date.now()) {
      finish()
      setState({ kind: "failed", error: expired })
      return
    }
    rememberExport(key, request)
    setPending((prior) => ({ ...prior, [scope]: request }))
    setState({ kind: "preparing", request })
    const response = await attempt(where.runtime, launchTool(where.viewer.id, "projects_exportProject", { org, project, selected: request.revision, scope }, request.idem))
    const reply = response.kind === "ok" ? response.value : undefined
    if (reply?.kind === "done" && Schema.is(ExportReceipt)(reply.value) && (!request.revision || request.revision === reply.value.sha)) {
      finish(Math.min(request.expires, reply.value.expires))
      setState(Date.now() >= reply.value.expires ? { kind: "failed", error: expired } : { kind: "ready", receipt: reply.value })
      return
    }
    const issue = reply?.kind === "refused" && reply.why.kind === "NotAnInput" ? reply.why : undefined
    const denied = reply?.kind === "refused" && reply.why.kind === "NotPermitted"
    const error = denied ? "Check your account and export access, then retry." : issue?.issues ?? "Could not verify the export. Retry when Git is available."
    const retry = denied || reply?.kind !== "refused" || issue?.retryable === true
    if (!retry) finish()
    setState(retry ? { kind: "retry", request, error } : { kind: "failed", error })
  }
  const action = (scope: ExportScope) => {
    const name = scope === "source" ? "source" : "complete project"
    const previous = pending[scope]
    return (
      <span className="flex flex-col items-start gap-1">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void prepare(scope)}>
          {previous ? `Resume ${name} export` : `Export ${name}`}
        </Button>
        {previous?.revision && previous.revision !== current ? <span className="text-xs text-muted-foreground">Revision {previous.revision.slice(0, 12)}</span> : null}
      </span>
    )
  }
  return (
    <Card className="gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>Export a copy</CardTitle>
        <div className="flex flex-wrap gap-2">
          {action("source")}
          {where.orgFrame?.role === "Owner" ? action("complete") : null}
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
      <p className="text-sm text-muted-foreground">
        Preparing a copy uses workspace compute. You can download it again for 10 minutes without using more points.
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
  const revision = canBuild && !thread && where.route.place === "settings" && where.route.params.section === "history"
    ? where.route.query.get("revision") : undefined
  const selected = Schema.is(SourceRevisionSchema.fields.sha)(revision) && !/^0+$/.test(revision) ? revision : undefined
  const setSelected = (sha?: string) => {
    const url = new URL(window.location.href)
    if (sha) url.searchParams.set("revision", sha)
    else url.searchParams.delete("revision")
    navigate(url.href, { replace: true })
  }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const load = async (request: SourceRequest) => {
    const response = await attempt(where.runtime, readSource(where.viewer.id, where.org, project, request))
    if (response.kind === "ok") return response.value
    setError(response.error ?? "Could not read project history. Try again.")
    return undefined
  }
  const compare = async ({ branch, head }: BranchHead, commit: string, action: SourceRecovery["action"]) => {
    setBusy(true)
    setComparison(undefined)
    setError(undefined)
    const selection = { branch, head, selected: commit, action }
    const result = await load({ kind: "compare", ...selection })
    if (result?.kind === "compare") setComparison({ recovery: { ...selection, tree: result.tree }, change: result, idem: ids.make("IdemKey"), thread: ids.make("ThreadId") })
    setBusy(false)
  }
  const open = async (branch?: string, start?: number) => {
    setBusy(true)
    setError(undefined)
    setComparison(undefined)
    const result = await load({ kind: "history", branch, start, head: start ? history?.head : undefined })
    if (result?.kind === "history") setHistory(result)
    setBusy(false)
  }
  const recover = async ({ recovery, idem, thread: newThread }: Comparison) => {
    const from = window.location.href
    setBusy(true)
    setError(undefined)
    const prompt = recovery.action === "undo" ? "Undo the selected change" : "Restore the selected version"
    const response = await attempt(where.runtime, launchTool(where.viewer.id, "chat_startThread", {
      org: where.org, project, thread: newThread, mode: "Build", prompt, recovery,
    }, idem))
    setBusy(false)
    if (response.kind === "ok" && response.value.kind === "done") {
      if (window.location.href === from) navigate(to.chat(where.org, project, newThread))
    } else {
      setError("Could not confirm the recovery thread. Retry this comparison to check the same request.")
    }
  }
  const actions = comparison ? (
    <div className="flex flex-wrap gap-2">
      {canBuild ? <Button size="sm" loading={busy} onClick={() => void recover(comparison)}>
        {comparison.recovery.action === "undo" ? "Undo in a new chat" : "Restore as a new change"}
      </Button> : null}
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => {
        setComparison(undefined)
        setError(undefined)
      }}>Cancel</Button>
    </div>
  ) : null
  if (thread) {
    if (!canBuild || !validSelection({ branch: thread.branch, head: thread.head, selected: thread.sha, action: "undo" })) return null
    return (
      <div aria-live="polite" className="flex flex-col items-end gap-2 self-end text-sm">
        {comparison ? (
          <>
            <p>Undo this change? Your live app stays the same.</p>
            {actions}
          </>
        ) : (
          <Button size="sm" variant="ghost" className="gap-1.5 px-2 text-xs text-muted-foreground" loading={busy} onClick={() => void compare(thread, thread.sha, "undo")}>
            {busy ? null : <Icon name="undo" />}Undo
          </Button>
        )}
        {error ? <Alert variant="warn">{error}</Alert> : null}
      </div>
    )
  }
  return (
    <>
      <Card className="min-w-0 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Version History</CardTitle>
          <Button size="sm" variant="outline" loading={busy && !comparison} disabled={busy} onClick={() => void open(history?.branch)}>
            {history ? "Refresh history" : "View history"}
          </Button>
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
            {actions}
          </div>
        ) : history ? (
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
      {canBuild ? <ExportPanel key={`${where.viewer.id}/${where.org}/${project}/${selected ?? "default"}/${where.orgFrame?.role}`}
        where={where} project={project} selected={selected} /> : null}
    </>
  )
}
