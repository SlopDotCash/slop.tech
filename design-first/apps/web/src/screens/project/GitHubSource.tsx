// spec/projects/index.md, "Story: Use GitHub as the source of truth"; spec/web/index.md, "The owner can connect source and inspect external CI from Export"
import { Alert, Button, Input, Label } from "@repo/ui"
import { useState } from "react"
import { sourceRunLabel } from "../../../gen/web.ts"
import { SaveBlob } from "../../shell/SavedCopy.tsx"
import { source, sourceArtifact, type SourceView } from "../../source.vibe"
import { attempt } from "../../run.ts"
import { browserRedirect } from "../../shell/browser.ts"
import type { Place } from "./acting.tsx"

export function GitHubSource({ place }: { readonly place: Place }) {
  const [download, setDownload] = useState<{ file: Blob; name: string }>()
  const [view, setView] = useState<SourceView>()
  const [repo, setRepo] = useState("")
  const [branch, setBranch] = useState("main")
  const [workflow, setWorkflow] = useState("")
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string>()
  const target = view?.binding
    ? { repo: view.binding.repo, branch: view.binding.branch, workflow: view.binding.workflow || workflow }
    : { repo, branch, workflow }
  const act = async (action: "read" | "connect" | "sync" | "disconnect" | "revoke" | "actions" | "run") => {
    setBusy(true)
    setProblem(undefined)
    const outcome = await attempt(place.runtime, source({ org: place.org, project: place.project, action,
      ...(action === "connect" ? { target } : {}),
    }))
    setBusy(false)
    if (outcome.kind === "failed") setProblem(outcome.error?.reason ?? "Source operation failed. Refresh before retrying.")
    else {
      setView({ ...outcome.value, installUrl: outcome.value.installUrl ?? view?.installUrl })
      if (outcome.value.url) browserRedirect(outcome.value.url)
    }
  }
  const artifact = async (run: number, id: number) => {
    setBusy(true)
    setProblem(undefined)
    const result = await attempt(place.runtime, sourceArtifact({ org: place.org, project: place.project, run, artifact: id }))
    setBusy(false)
    if (result.kind === "failed") setProblem(result.error?.reason ?? "Artifact could not be verified.")
    else setDownload({ file: result.value, name: `github-artifact-${id}.zip` })
  }
  const chooseWorkflow = (
    <>
      <Label htmlFor="github-workflow">GitHub Actions workflow filename</Label>
      <Input id="github-workflow" value={workflow} placeholder="ci.yml" onChange={event => setWorkflow(event.target.value)} />
      <p className="text-xs text-muted-foreground">Choose a workflow that accepts workflow_dispatch. Its filename and ID are fixed once authorized.</p>
    </>
  )
  const connected = view?.binding?.active === 1
  const suspended = view?.binding?.suspended === 1
  return (
    <section aria-label="GitHub source" className="flex flex-col gap-3 border-t border-border pt-4">
      {download ? <SaveBlob file={download.file} name={download.name} /> : null}
      <h3 className="font-medium">Source and CI</h3>
      <p className="text-sm text-muted-foreground">Slop keeps your repository, versions and hosting by default. Connect a GitHub App to make your repository authoritative. Sync preserves both copies if they conflict.</p>
      {problem ? <Alert variant="destructive">{problem}</Alert> : null}
      <Button variant="outline" disabled={busy} onClick={() => void act("read")}>Refresh connection</Button>
      {view?.binding ? <p className="break-all text-sm">{view.binding.repo} · {view.binding.branch} · {connected ? "GitHub connected" : suspended ? "Checks paused" : "Internal source"}<br />{view.binding.head || "Not synchronized"}</p> : null}
      {connected ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void act("sync")}>Sync source</Button>
            <Button variant="outline" disabled={busy} onClick={() => void act("disconnect")}>Sync and return to internal</Button>
            <Button variant="outline" disabled={busy} onClick={() => void act("revoke")}>Revoke connection</Button>
          </div>
          <p className="text-xs text-muted-foreground">Revoking keeps the last synchronized copy. Returning to Slop uses credits for future checks.</p>
          {view?.binding?.workflow ? (
            <>
              <p className="text-sm">GitHub Actions runs {view.binding.workflow} on each synced main revision for zero Slop credits. GitHub usage charges may apply. Publishing requires separate approval.</p>
              <div className="flex gap-2">
                <Button disabled={busy} onClick={() => void act("run")}>Run on GitHub</Button>
                <Button variant="outline" disabled={busy} onClick={() => void act("actions")}>Refresh GitHub runs</Button>
              </div>
              {view.runs?.length === 0 ? <p className="text-sm">No matching run reported yet.</p> : null}
              {view.runs?.map(run => <div key={run.id} className="flex flex-col gap-1 text-sm">
                <a href={run.html_url} target="_blank" rel="noreferrer">Run {run.id}, attempt {run.run_attempt}: {sourceRunLabel(view.binding?.head ?? "", run.head_sha, run.status, run.conclusion ?? "")}</a>
                <code className="break-all text-xs">{run.head_sha}</code>
                {run.artifacts.map(file => <p key={file.id} className="break-all text-xs">{file.name} · {file.size_in_bytes} bytes · {file.digest}<Button size="sm" variant="outline" disabled={busy} onClick={() => void artifact(run.id, file.id)}>Download verified artifact</Button></p>)}
              </div>)}
            </>
          ) : (
            <>
              <p className="text-sm">Slop checks use credits. Sync the workflow to GitHub before switching to GitHub Actions.</p>
              {chooseWorkflow}
              <Button disabled={busy || workflow.trim() === ""} onClick={() => void act("connect")}>Authorize GitHub Actions</Button>
            </>
          )}
        </>
      ) : view === undefined ? null : (
        <>
          {view.installUrl ? <a className="text-sm underline" href={view.installUrl} target="_blank" rel="noreferrer">Install or configure the Slop GitHub App</a> : null}
          {suspended ? (
            <>
              <Alert variant="destructive">GitHub access was revoked. Reconnect or use the last synchronized copy and spend Slop credits on future checks.</Alert>
              <Button variant="outline" disabled={busy} onClick={() => void act("revoke")}>Return to Slop checks</Button>
            </>
          ) : null}
          {view.binding ? (
            <p className="text-sm">{view.binding.workflow ? `GitHub Actions · ${view.binding.workflow}` : "Slop checks"}</p>
          ) : (
            <>
              <Label htmlFor="github-repo">Repository</Label><Input id="github-repo" value={repo} placeholder="owner/repository" onChange={event => setRepo(event.target.value)} />
              <Label htmlFor="github-branch">Branch</Label><Input id="github-branch" value={branch} onChange={event => setBranch(event.target.value)} />
              {chooseWorkflow}
              <p className="text-xs text-muted-foreground">Leave the workflow blank to use Slop credits for checks and choose a workflow later. The repository and branch are fixed after authorization.</p>
            </>
          )}
          <Button disabled={busy || target.repo === ""} onClick={() => void act("connect")}>{view.binding ? "Reconnect GitHub" : "Authorize GitHub App"}</Button>
        </>
      )}
    </section>
  )
}
