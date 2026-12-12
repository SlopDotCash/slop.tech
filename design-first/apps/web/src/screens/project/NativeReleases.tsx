// spec/builds/index.md, "Story: Create the app"; spec/web/index.md, "Story: Create the app, follow its build and publish it"
import { Alert, Badge, Button, Dialog, DialogClose, DialogContent, DialogTitle, Disclosure, Input, Label, Select, SelectOption } from "@repo/ui"
import { nativeArtifact, nativeDestinations, type NativeJob, type NativeRequest, type NativeResponse, type NativeTrack, validRunnerUrl } from "@vc/kit"
import { useState } from "react"
import type { AppView } from "../../building.vibe"
import { delivery } from "../../native.vibe"
import { attempt } from "../../run.ts"
import { SaveBlob } from "../../shell/SavedCopy.tsx"
import type { Place } from "./acting.tsx"

type Track = typeof NativeTrack.Type
type Details = Extract<NativeResponse, { job: NativeJob }>
const titles: Record<Track, string> = {
  TestFlightExternal: "External TestFlight testers", AppStore: "App Store", PlayClosedTesting: "Google Play closed testing",
  GooglePlay: "Google Play production", MacAppStore: "Mac App Store", MicrosoftStore: "Microsoft Store",
  SnapCandidate: "Snap Store candidate (public)", SnapStore: "Snap Store stable",
}
const statuses = {
  unconfirmed: "Unconfirmed. Check your publisher account before trying again.", submitted: "Submitted",
  in_review: "In review", released: "Released", rejected: "Rejected",
}

function Destination({ place, version, target }: { place: Place; version?: number; target: NativeJob["target"] }) {
  const [appId, setAppId] = useState("")
  const [reply, setReply] = useState<Details>()
  const [history, setHistory] = useState<readonly NativeJob[]>()
  const [track, setTrack] = useState<Track>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [file, setFile] = useState<Blob>()
  const platform = nativeDestinations[target]
  const scope = { org: place.org, project: place.project, target }
  const job = reply?.job
  const current = job && job.build === version ? job : undefined
  const installer = current && nativeArtifact(current, "preview")
  const store = current && nativeArtifact(current, "store")
  const latest = (destination: Track) => reply?.receipts?.find((receipt) => receipt.track === destination)
  const selected = (item: NativeJob) => ({ ...scope, appId: item.appId, version: item.build, jobId: item.id, ref: item.ref })
  const send = async (request: NativeRequest) => {
    if (busy) return
    setBusy(true)
    setError(undefined)
    const outcome = await attempt(place.runtime, delivery(request))
    setBusy(false)
    setTrack(undefined)
    if (outcome.kind === "failed") {
      setError(outcome.error?.reason ?? "Could not verify the build.")
      return
    }
    if (outcome.value.file) {
      setFile(outcome.value.file)
      return
    }
    const value = outcome.value.value
    if ("jobs" in value) {
      setHistory(value.jobs)
      return
    }
    setFile(undefined)
    setAppId(value.job.appId)
    setReply({ job: value.job, receipts: value.receipts ?? (value.job.id === job?.id ? reply?.receipts : undefined) })
    setHistory(undefined)
  }
  return <>
    {version ? <>
      <Label htmlFor="store-id">Application ID</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input id="store-id" disabled={busy} className="min-w-0 flex-1" value={appId}
          onChange={(e) => { setAppId(e.currentTarget.value.trim()); setReply(undefined); setFile(undefined); setError(undefined) }} />
        {current ? null : <Button disabled={busy || !appId} onClick={() => void send({ ...scope, action: "build", appId, version })}>Build for {platform.name}</Button>}
      </div>
    </> : null}
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void send({ ...scope, action: "history" })}>Build history</Button>
      {busy ? <span role="status" className="text-sm">Checking with the signing host…</span> : null}
    </div>
    {history ? <div className="flex flex-col items-start gap-1">
      {history.length ? history.map((item) => <Button key={item.id} disabled={busy} variant="outline" size="sm" className="h-auto whitespace-normal break-all text-left"
        onClick={() => void send({ ...selected(item), action: "refresh" })}>
        {item.appId} · Build {item.build} · {item.status}{item.preview ? " · Preview running" : ""}
      </Button>) : <p className="text-sm">No builds for this platform yet.</p>}
    </div> : null}
    {error ? <Alert variant="destructive">{error}</Alert> : null}
    {job ? <div className="flex flex-wrap items-center gap-2 text-sm">
      <Badge>{job.status}</Badge><span className="break-all">{job.appId} · Build {job.build} · {job.ref.slice(0, 12)}</span>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void send({ ...selected(job), action: "refresh" })}>Check build and submissions</Button>
      {current && (job.status === "failed" || job.status === "cancelled") ?
        <Button size="sm" disabled={busy} onClick={() => void send({ ...selected(job), action: "retry" })}>Retry build</Button> : null}
      {job.preview ? <>
        {current && validRunnerUrl(job.preview.streamUrl) ? <a className="underline" href={job.preview.streamUrl} target="_blank" rel="noreferrer">Open device preview</a> : null}
        <Button size="sm" variant="outline" disabled={busy} onClick={() => {
          if (job.preview) void send({ ...selected(job), action: "stop", sessionId: job.preview.id })
        }}>Stop preview</Button>
      </> : installer ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void send({ ...selected(job), action: "preview", checksum: installer.sha256 })}>Preview on {platform.name}</Button> : null}
      {installer && platform.device === "desktop" ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void send({ ...selected(job), action: "download", checksum: installer.sha256 })}>Download installer</Button> : null}
      {file && installer ? <SaveBlob file={file} name={installer.name} /> : null}
    </div> : null}
    {reply?.receipts?.map((receipt) => <div key={receipt.id} role="status" className="flex flex-col gap-1 text-sm">
      <span>{titles[receipt.track]} · {statuses[receipt.status]} {receipt.reason}</span>
      <span className="break-all text-xs text-muted-foreground">Receipt {receipt.id}</span>
      {receipt.url && validRunnerUrl(receipt.url) ? <a className="underline" href={receipt.url} target="_blank" rel="noreferrer">View at the store</a> : null}
    </div>)}
    {store ? <div className="flex flex-wrap gap-2">
      {platform.tracks.map((item) => {
        const previous = latest(item)
        return <Button key={item} size="sm" variant="outline" disabled={busy || (previous !== undefined && previous.status !== "rejected")} onClick={() => setTrack(item)}>
          {previous?.status === "rejected" ? "Resubmit to " : ""}{titles[item]}
        </Button>
      })}
    </div> : null}
    {track && current && store ? <Dialog open onOpenChange={(open) => { if (!open && !busy) setTrack(undefined) }}>
      <DialogContent>
        <DialogTitle>Submit to {titles[track]}?</DialogTitle>
        <p className="break-all text-sm">{appId} · Build {version} from {current.ref}</p>
        <p className="break-all font-mono text-xs">{store.name} · SHA-256 {store.sha256}</p>
        <p className="text-sm">The publisher account linked to this project will submit this package. The store may make it available to this audience after review.</p>
        <div className="flex justify-end gap-2">
          <DialogClose asChild><Button disabled={busy} variant="outline">Cancel</Button></DialogClose>
          <Button disabled={busy} onClick={() => void send({ ...selected(current), action: "submit", track, checksum: store.sha256, rejected: latest(track)?.id })}>Approve submission</Button>
        </div>
      </DialogContent>
    </Dialog> : null}
  </>
}

export function NativeReleases({ place, view }: { place: Place; view: AppView }) {
  const [target, setTarget] = useState<NativeJob["target"]>("ios")
  const app = view.hosting.app
  if (!app.live || app.gone) return null
  const version = app.withdrawn || app.paused || app.previewDown || app.publishedDown || app.live !== app.preview || view.build.outOfDate ? undefined : app.live
  return <Disclosure summary="Publish to stores" className="rounded-xl border border-border p-3">
    <div className="flex flex-col gap-3 pt-3">
      <p className="text-sm text-muted-foreground">{version ? `Package preview ${version} with your publisher account. Set up the app listing and signing profile first. This leaves your website unchanged.` :
        view.build.outOfDate ? "Update the app to include your design changes." : "New packages need a current, available preview."}</p>
      <Label htmlFor="store-target">Platform</Label>
      <Select id="store-target" value={target} onValueChange={(next) => {
        if (Object.hasOwn(nativeDestinations, next)) setTarget(next as NativeJob["target"])
      }}>
        {Object.entries(nativeDestinations).map(([key, item]) => <SelectOption key={key} value={key}>{item.name}</SelectOption>)}
      </Select>
      <Destination key={[place.org, place.project, version, target].join("/")} place={place} version={version} target={target} />
    </div>
  </Disclosure>
}
