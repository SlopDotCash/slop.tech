// spec/builds/index.md, "Story: Create the app"; spec/builds/index.md, "Story: Choose a runner and authorize native work"; spec/web/index.md, "Story: Create the app, follow its build and publish it"
import { pointUnits } from "../../../gen/billing__prices.ts"
import { Alert, Badge, Button, Dialog, DialogClose, DialogContent, DialogTitle, Disclosure, Input, Label, Select, SelectOption } from "@repo/ui"
import { ids, nativePrices, nativeArtifact, nativeDestinations, type IdemKey, type NativeJobView, type NativeRequest, type NativeResponse, type NativeTrack, validRunnerUrl } from "@vc/kit"
import { useRef, useState } from "react"
import type { AppView } from "../../building.vibe"
import { delivery } from "../../native.vibe"
import { attempt } from "../../run.ts"
import { SaveBlob } from "../../shell/SavedCopy.tsx"
import type { Place } from "./acting.tsx"

type Track = typeof NativeTrack.Type
type Details = Extract<NativeResponse, { job: NativeJobView }>
type Target = NativeJobView["target"]
type Stop = Extract<NativeRequest, { action: "stop" }>
const titles: Record<Track, string> = {
  TestFlightExternal: "External TestFlight testers", AppStore: "App Store", PlayClosedTesting: "Google Play closed testing",
  GooglePlay: "Google Play production", MacAppStore: "Mac App Store", MicrosoftStore: "Microsoft Store",
  SnapCandidate: "Snap Store candidate (public)", SnapStore: "Snap Store stable",
}
const statuses = {
  unconfirmed: "Unconfirmed. Check your publisher account before trying again.", submitted: "Submitted",
  in_review: "In review", released: "Released", rejected: "Rejected",
}

type Runner = "slop" | "github"
interface History {
  readonly runner: Runner
  readonly jobs: readonly NativeJobView[]
}
function Destination({ place, version, target, initial, busy, setBusy }: {
  place: Place
  version?: number
  target: Target
  initial: History
  busy: boolean
  setBusy: (busy: boolean) => void
}) {
  const inFlightRef = useRef(false)
  const [runner, setRunner] = useState(initial.runner)
  const [appId, setAppId] = useState("")
  const [reply, setReply] = useState<Details>()
  const [history, setHistory] = useState<readonly NativeJobView[] | undefined>(initial.jobs)
  const [track, setTrack] = useState<Track>()
  const [error, setError] = useState<string>()
  const [file, setFile] = useState<Blob>()
  const [pending, setPending] = useState<{ request: string; key: IdemKey }>()
  const platform = nativeDestinations[target]
  const scope = { org: place.org, project: place.project, target, runner }
  const job = reply?.job
  const current = job && job.build === version ? job : undefined
  const installer = current && nativeArtifact(current, "preview")
  const store = current && nativeArtifact(current, "store")
  const latest = (destination: Track) => reply?.receipts?.find((receipt) => receipt.track === destination)
  const selected = (item: NativeJobView) => ({ ...scope, appId: item.appId, version: item.build, jobId: item.id, ref: item.ref })
  const stopsOf = (jobs: readonly NativeJobView[], on: Runner): Stop[] =>
    jobs.flatMap((item) => item.preview ? [{ ...selected(item), runner: on, action: "stop" as const, sessionId: item.preview.id }] : [])
  const [stops, setStops] = useState(() => stopsOf(initial.jobs, initial.runner))
  const send = async (request: NativeRequest) => {
    if (busy || inFlightRef.current) return
    inFlightRef.current = true
    setBusy(true)
    setError(undefined)
    if (request.action === "history" || request.action === "refresh") {
      if (request.action === "history") setHistory(undefined)
      else setAppId(request.appId)
      setReply(undefined)
      setFile(undefined)
    }
    const serialized = JSON.stringify(request)
    const key = pending?.request === serialized ? pending.key : ids.make("IdemKey")
    const billable = request.action === "build" || request.action === "retry" || request.action === "preview" || request.action === "submit"
    if (billable) setPending({ request: serialized, key })
    const outcome = await attempt(place.runtime, delivery(request, key))
    inFlightRef.current = false
    setBusy(false)
    setTrack(undefined)
    if (outcome.kind === "failed") {
      setError(outcome.error?.reason ?? "Could not verify the build.")
      return
    }
    if (billable) setPending(undefined)
    if (outcome.value.file) {
      setFile(outcome.value.file)
      return
    }
    const value = outcome.value.value
    if ("jobs" in value) {
      const active = value.runner ?? runner
      setRunner(active)
      const sessions = stopsOf(value.jobs, active)
      setStops((prior) => [...sessions, ...prior.filter((stop) => stop.runner === active && !value.jobs.some((item) => item.id === stop.jobId))])
      setHistory(value.jobs)
      return
    }
    const session = value.job.preview
    setStops((prior) => {
      const other = prior.filter((stop) => stop.jobId !== value.job.id)
      return session ? [...other, { ...selected(value.job), action: "stop", sessionId: session.id }] : other
    })
    if (request.action === "stop" && request.jobId !== job?.id) {
      setHistory((prior) => prior?.map((item) => item.id === value.job.id ? value.job : item))
      return
    }
    setFile(undefined)
    setAppId(value.job.appId)
    setReply({ job: value.job, receipts: value.receipts ?? (value.job.id === job?.id ? reply?.receipts : undefined) })
    setHistory(undefined)
  }
  return <>
    <Badge>{runner === "github" ? "GitHub Actions" : "Slop runners"}</Badge>
    <p className="text-sm text-muted-foreground">{runner === "github"
      ? "Use the connected GitHub workflow for builds and submissions. GitHub handles runner charges."
      : `Slop builds and new retries cost ${(nativePrices.build.reserveUnits / pointUnits).toLocaleString("en-US", { maximumFractionDigits: 4 })} points for up to 30 minutes. Submissions cost ${(nativePrices.submit.reserveUnits / pointUnits).toLocaleString("en-US", { maximumFractionDigits: 4 })} points for up to 5 minutes.`}
      {" "}Slop device previews cost {(nativePrices.preview.reserveUnits / pointUnits).toLocaleString("en-US", { maximumFractionDigits: 4 })} points for up to 10 minutes on either runner. Build history checks the current project runner.</p>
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
        {item.appId} · Build {item.build} · {runner === "github" && item.status === "succeeded" ? "Build succeeded · Check packages" : item.status}{item.preview ? " · Preview running" : ""}
      </Button>) : <p className="text-sm">No builds for this platform yet.</p>}
    </div> : null}
    {error ? <Alert variant="destructive">{error}</Alert> : null}
    {job ? <div className="flex flex-wrap items-center gap-2 text-sm">
      <Badge>{job.status}</Badge><span className="break-all">{job.appId} · Build {job.build} · {job.ref.slice(0, 12)}</span>
      {job.status === "expired" || job.status === "unavailable" ?
        <span role="status">Build a new checked version to download, preview or submit a package.</span> : null}
      {job.status === "unconfirmed" ? <span role="status">Check this build again to confirm the result.</span> : null}
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void send({ ...selected(job), action: "refresh" })}>Check build and submissions</Button>
      {current && (job.status === "failed" || job.status === "cancelled") ?
        <Button size="sm" disabled={busy} onClick={() => void send({ ...selected(job), action: "retry" })}>Retry build</Button> : null}
      {job.preview && installer && validRunnerUrl(job.preview.streamUrl) ? <a className="underline" href={job.preview.streamUrl} target="_blank" rel="noreferrer">Open device preview</a> : null}
      {!job.preview && installer ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void send({ ...selected(job), action: "preview", checksum: installer.sha256 })}>Preview on {platform.name}</Button> : null}
      {installer && platform.device === "desktop" ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void send({ ...selected(job), action: "download", checksum: installer.sha256 })}>Download installer</Button> : null}
      {file && installer ? <SaveBlob file={file} name={installer.name} /> : null}
    </div> : null}
    {stops.map((stop) => <div key={stop.sessionId} className="flex flex-wrap items-center gap-2 text-sm">
      <span className="break-all">{stop.appId} · Build {stop.version}</span>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void send(stop)}>Stop preview</Button>
    </div>)}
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
        <p className="text-sm">{runner === "github" ? "This submission runs in GitHub Actions and uses no Slop points." : `Slop charges ${(nativePrices.submit.reserveUnits / pointUnits).toLocaleString("en-US", { maximumFractionDigits: 4 })} points when the host accepts this submission for up to 5 minutes.`}</p>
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
  const [target, setTarget] = useState<Target>("ios")
  const [initial, setInitial] = useState<History>()
  const [failure, setFailure] = useState<string>()
  const [busy, setBusy] = useState(false)
  const readingRef = useRef(0)
  const checkHistory = async (platform: Target) => {
    const request = ++readingRef.current
    setTarget(platform)
    setFailure(undefined)
    setInitial(undefined)
    const result = await attempt(place.runtime, delivery({ org: place.org, project: place.project, target: platform, action: "history" }))
    if (request !== readingRef.current) return
    if (result.kind === "failed") setFailure(result.error?.reason ?? "Could not verify the selected runner.")
    else if (result.value.value && "jobs" in result.value.value && result.value.value.runner) setInitial({ runner: result.value.value.runner, jobs: result.value.value.jobs })
    else setFailure("Could not verify the selected runner.")
  }
  const app = view.hosting.app
  if (!app.live || app.gone) return null
  const version = app.withdrawn || app.paused || app.previewDown || app.publishedDown || app.live !== app.preview || view.build.outOfDate ? undefined : app.live
  return <Disclosure summary="Publish to stores" disabled={busy} onOpenChange={(open) => { if (open) void checkHistory(target) }} className="rounded-xl border border-border p-3">
    <div className="flex flex-col gap-3 pt-3">
      <p className="text-sm text-muted-foreground">{version ? `Package preview ${version} with your publisher account. Set up the app listing and signing profile first. This leaves your website unchanged.` :
        view.build.outOfDate ? "Update the app to include your design changes." : "New packages need a current, available preview."}</p>
      <Label htmlFor="store-target">Platform</Label>
      <Select id="store-target" value={target} disabled={busy} onValueChange={(next) => {
        if (Object.hasOwn(nativeDestinations, next)) void checkHistory(next as Target)
      }}>
        {Object.entries(nativeDestinations).map(([key, item]) => <SelectOption key={key} value={key}>{item.name}</SelectOption>)}
      </Select>
      {initial ? <Destination key={target} place={place} version={version} target={target} initial={initial} busy={busy} setBusy={setBusy} />
        : failure ? <><Alert variant="destructive">Build history is unavailable for {nativeDestinations[target].name}. {failure}</Alert>
          <Button variant="outline" onClick={() => void checkHistory(target)}>Check build history again</Button></>
          : <p role="status" className="text-sm">Checking the runner and build history…</p>}
    </div>
  </Disclosure>
}
