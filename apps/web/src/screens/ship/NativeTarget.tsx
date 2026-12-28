// spec/builds/index.md, "Story: Build for every screen"; spec/builds/index.md, "Story: Reach the store"; spec/builds/index.md, "Story: Try it on a device I don't own"
import { Alert, Badge, Button, Card, CardTitle, CopyButton, FileUpload, Input, Label, useToast } from "@repo/ui"
import { deviceCents, devicePeriod, minuteSeconds } from "@vc/billing"
import { ids, nativeChannels as channels, type AskId, type IdemKey } from "@vc/kit"
import { useReducer, useState } from "react"
import { Link } from "../../Link.tsx"
import { useLive } from "../../live.ts"
import { points } from "../../money.ts"
import { href } from "../../routes.ts"
import { attempt } from "../../run.ts"
import { hasPasskey, registerPasskey, verifyStepUp } from "../../session.vibe"
import { useFrame, valueOf } from "../../shell/watches.ts"
import { studioSelection, workspaceName, type Where } from "../../shell/where.ts"
import { launchTool } from "../../transport.vibe"
import { chatOf } from "../chat/chatFrames.ts"
import { watchDevice, type PackageFile, type Target, type Track } from "./device.vibe"
import { deviceTargets, type NativeId, secureUrl, SESSION_IDLE_LIMIT, type ShipAct, type TargetId } from "./frames.ts"
import { releaseAsk, type ReleaseProject } from "./release.vibe"

const audiences: Record<Track, string> = {
  TestFlightExternal: "External testers in the selected TestFlight group",
  PlayClosedTesting: "Members of the closed testing track",
  SnapCandidate: "Anyone who installs from the candidate channel",
  AppStore: "Customers in the selected App Store regions",
  MacAppStore: "Customers in the selected Mac App Store regions",
  GooglePlay: "Customers in the selected Google Play countries",
  MicrosoftStore: "Customers in the selected Microsoft Store markets",
  SnapStore: "Anyone who installs from the stable channel",
}

const setup = {
  ios: ["Apple Developer membership", "App Store Connect API access", "App record in App Store Connect", "App privacy answers"],
  android: ["Play Console account", "Play API access", "App record in Play Console"],
  macos: ["Developer ID certificate and App Store distribution profile on the Mac runner"],
  windows: ["Azure signing profile and Partner Center account"],
  linux: ["Snap registered with the Snap Store and update signing configured"],
}

function Credentials({ id, act, info }: { id: NativeId; act: ShipAct; info: Target }) {
  const [first, setFirst] = useState("")
  const [second, setSecond] = useState("")
  const [secret, setSecret] = useState("")
  const apple = id === "ios" || id === "macos"
  const azure = id === "windows"
  const fields = apple ? { kid: first.trim(), iss: second.trim() } : azure ? { azureTenantId: first.trim(), azureClientId: second.trim() } : {}
  const locked = act.busy || ((apple || azure) && (!first.trim() || !second.trim()))
  const { toast } = useToast()
  const save = async (value: string) => {
    if (!value.trim() || locked) return
    if (await act.run("builds_addKey", { key: id, platform: info.platform, secret: value, ...fields }, "Signing identity saved")) setSecret("")
  }
  const upload = async (file?: File) => {
    if (!file) return
    try {
      await save(await file.text())
    } catch {
      toast({ title: "Could not read the signing key", variant: "danger" })
    }
  }
  return (
    <Card className="gap-3">
      <CardTitle>Signing identity</CardTitle>
      <p className="text-sm text-muted-foreground">Encrypted for your organization. Signing profiles stay on the trusted runner.</p>
      {apple || azure ? <div className="grid gap-3 sm:grid-cols-2">
        <Label className="grid gap-2">{apple ? "Key ID" : "Tenant ID"}<Input value={first} onChange={(e) => setFirst(e.target.value)} /></Label>
        <Label className="grid gap-2">{apple ? "Issuer ID" : "Client ID"}<Input value={second} onChange={(e) => setSecond(e.target.value)} /></Label>
      </div> : null}
      {apple || id === "android"
        ? <FileUpload accept={apple ? ".p8" : ".json"} label={apple ? "Choose App Store Connect private key" : "Choose Play service account JSON"} onFilesChange={(files) => void upload(files[0])} disabled={locked} />
        : <div className="flex flex-wrap items-end gap-2">
          <Label className="grid flex-1 gap-2">{azure ? "Client secret" : "Snapcraft store credentials"}<Input type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} /></Label>
          <Button disabled={locked || !secret.trim()} onClick={() => void save(secret)}>Save credential</Button>
        </div>}
      {azure && info.state.todo > 0 ? <div className="flex flex-col items-start gap-2">
        <p className="text-sm text-muted-foreground">An unsigned installer triggers an unknown publisher warning and cannot go to the Microsoft Store.</p>
        <Button variant="outline" disabled={act.busy} onClick={() => void act.run("builds_shipUnsigned", { key: id }, "Unsigned downloads enabled")}>Use unsigned downloads</Button>
      </div> : null}
    </Card>
  )
}

type Prompt = { ask: AskId; idem: IdemKey; enroll: boolean; track?: Track; file: PackageFile }

function Distribution({ info, where, id, project }: { info: Target; where: Where; id: NativeId; project: ReleaseProject }) {
  const [busy, setBusy] = useState(false)
  const [active, setActive] = useState<Prompt>()
  const { toast } = useToast()
  const store = info.storeFile
  const preview = info.previewFile

  const request = async (file: PackageFile, track?: Track, prior?: Prompt, button?: HTMLButtonElement) => {
    if (busy) return
    setBusy(true)
    const idem = prior?.idem ?? ids.make("IdemKey")
    if (prior?.enroll) {
      const enrolled = await attempt(where.runtime, registerPasskey(where.viewer.id))
      if (enrolled.kind === "ok") setActive({ ...prior, enroll: false })
      else toast({ title: "Could not register a passkey", variant: "danger" })
      setBusy(false)
      return
    }
    if (prior) {
      const verified = await attempt(where.runtime, verifyStepUp({ ask: prior.ask, person: where.viewer.id }))
      if (!button?.isConnected) return
      if (verified.kind !== "ok") {
        toast({ title: "Passkey verification failed", variant: "danger" })
        setBusy(false)
        return
      }
    }
    const body = { ...project, key: id, ...file, ...(track ? { track } : { listed: true }) }
    const response = await attempt(where.runtime, launchTool(where.viewer.id, track ? "builds_submitForReview" : "builds_publishDownload", body,
      idem, prior ? { kind: "approved", ask: prior.ask } : { kind: "inline" }))
    setActive(undefined)
    if (response.kind === "ok" && response.value.kind === "done") {
      toast({ title: track ? "Store submission requested" : "Publishing download", variant: "success" })
    } else if (response.kind === "ok" && response.value.kind === "refused" && response.value.why.kind === "NeedsBrowser") {
      const ask = releaseAsk(response.value.why.url)
      const held = await attempt(where.runtime, hasPasskey(where.viewer.id))
      if (ask && held.kind === "ok") setActive({ file, track, ask, idem, enroll: !held.value })
      else toast({ title: "Could not start passkey approval", variant: "danger" })
    } else toast({ title: "Release unavailable. Refresh to review the latest build.", variant: "danger" })
    setBusy(false)
  }

  if (!preview) return null
  return (
    <Card className="gap-3">
      <CardTitle>Build {preview.build} · v{preview.version}</CardTitle>
      <p className="break-all font-mono text-xs text-muted-foreground">{preview.appId} · {preview.revision}</p>
      {active ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm">Approve build {active.file.build} of {where.project?.name ?? project.project} for {active.track ? channels[active.track] : "public download"}.</p>
          <p className="text-sm">Publisher · {project.org === where.org ? workspaceName(where) : project.org}</p>
          <p className="text-sm">Audience · {active.track ? audiences[active.track] : "Anyone with the public download link"}</p>
          <p className="break-all font-mono text-xs">SHA-256 {active.file.sha256}</p>
          <div className="flex gap-2">
            <Button loading={busy} onClick={(event) => void request(active.file, active.track, active, event.currentTarget)}>{active.enroll ? "Add a passkey" : "Approve with passkey"}</Button>
            <Button variant="outline" disabled={busy} onClick={() => setActive(undefined)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {store ? info.eligibleTracks.map((track) =>
            <Button key={track} variant="outline" disabled={busy} onClick={() => void request(store, track)}>Submit to {channels[track]}</Button>) : null}
          {info.canPublish ? <Button disabled={busy} onClick={() => void request(preview)}>Release download</Button> : null}
          {info.state.publishing ? <span role="status">Publishing installer and update feed…</span> : null}
        </div>
      )}
    </Card>
  )
}

function StoreHistory({ info }: { info: Target }) {
  const { state, metadata } = info
  return (
    <>
      {state.sending ? <p role="status">Waiting for {channels[state.requestedTrack]} to confirm the submission.</p> : null}
      {state.sent > 0 ? <p role="status">Build {state.sent} · {channels[state.track]} · {state.submission}</p> : null}
      {metadata.receipts.map((receipt) => {
        const link = secureUrl(receipt.url)
        const uncertain = receipt.status === "unconfirmed"
        const identity = { job: { id: receipt.jobId, clientReference: receipt.clientReference }, release: { id: receipt.id, sha256: receipt.sha256 } }
        return (
          <details key={receipt.id} open={uncertain} className="rounded-md border p-3 text-sm">
            <summary className="cursor-pointer">Build {receipt.build} · {channels[receipt.track]} · {receipt.status.replace("_", " ")}</summary>
            {uncertain ? <p className="mt-2">Ask your runner operator to verify the store submission with these IDs. We’ll keep checking without resending the package.</p> : null}
            <p className="mt-2 break-all font-mono text-xs">Receipt {receipt.id}</p>
            <p className="break-all font-mono text-xs">Job {receipt.jobId}</p>
            <p className="break-all font-mono text-xs">SHA-256 {receipt.sha256}</p>
            <div className="mt-2 flex items-center gap-2">
              <CopyButton value={JSON.stringify(identity)} label="Copy receipt details" />
              {link ? <a href={link.href} target="_blank" rel="noopener noreferrer" className="underline">Open submission</a> : null}
            </div>
          </details>
        )
      })}
    </>
  )
}

function NativeTarget({ info, name, id, act, where, project, matchesPackage }: {
  info: Target; name: string; id: NativeId; act: ShipAct; where: Where; project: ReleaseProject; matchesPackage: boolean
}) {
  const [appId, setAppId] = useState("")
  const [version, setVersion] = useState("1.0.0")
  const { metadata, state, revision } = info
  const github = info.engine === "GitHubNative"
  const queue = state.paused && !github
  const item = setup[id][info.checklistTotal - state.todo]
  const running = state.build === "Building" || state.build === "Signing"
  const feed = secureUrl(metadata.publishedFeedUrl)
  const installer = secureUrl(metadata.publishedDownloadUrl)
  const testers = [...metadata.invitedTesterEmails, ...metadata.activeTesterEmails]
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{name}</h2>
        <span className="text-sm text-muted-foreground">{info.engine === "InternalNative" ? "Slop runner · Uses points" : "GitHub Actions · 0 Slop points"}</span>
      </div>
      {info.engine === "UnconfiguredGitHub" ? <Alert variant="warn">Choose a protected signing environment and publisher key in project settings to enable native builds.</Alert>
      : !state.added ? (
        <Card className="gap-4">
          <CardTitle>Set up {name}</CardTitle>
          <p className="text-sm text-muted-foreground">Use the identifier registered with the store and the signing profile on your runner.</p>
          <div className="flex flex-wrap items-end gap-3">
            <Label className="grid flex-1 gap-2">{id === "linux" ? "Snap name" : id === "android" ? "Package name" : id === "windows" ? "Package identity" : "Bundle ID"}
              <Input value={appId} onChange={(e) => setAppId(e.target.value)} />
            </Label>
            <Button disabled={act.busy || !appId.trim()} onClick={() => void act.run("builds_addTarget", { key: id, target: info.platform, [id === "android" || id === "linux" ? "packageName" : "bundleId"]: appId.trim() }, name + " added")}>Add {name}</Button>
          </div>
        </Card>
      ) : !github && (!state.hasKey || !info.hasOrgKey) && !state.unsigned && !running ? <Credentials id={id} info={info} act={act} /> : item && state.todo > 0 ? (
        <Card className="gap-3">
          <CardTitle>Your part · {info.checklistTotal - state.todo} of {info.checklistTotal} done</CardTitle>
          <div className="flex items-center justify-between gap-2">
            <span>{item}</span>
            <Button disabled={act.busy} onClick={() => void act.run("builds_completeItem", { key: id }, "Setup item confirmed")}>Mark done</Button>
          </div>
        </Card>
      ) : (
        <Card className="gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{metadata.bundleId ?? metadata.packageName}</CardTitle>
            {state.started ? <Badge variant={state.build === "Failed" ? "danger" : "neutral"}>Build {state.started} · {state.build}</Badge> : null}
          </div>
          {!github && info.hasOrgKey && !state.unsigned ? <span className="text-sm text-muted-foreground">Reused from your organization</span> : null}
          {running ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="break-all font-mono text-xs">{metadata.activeRef}</span>
              <Button variant="outline" disabled={act.busy} onClick={() => void act.run("builds_stopBuild", { key: id }, "Stop requested")}>Stop build</Button>
            </div>
          ) : state.waiting ? <p>Build paused until billing resumes.</p> : !revision ? (
            <p className="text-sm">A checked main revision and a configured {name} runner are required before building.</p>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-32 flex-1"><span className="text-sm">Checked main</span><p className="break-all font-mono text-xs text-muted-foreground">{revision}</p></div>
              <Label className="grid w-36 gap-2">Version<Input value={version} onChange={(e) => setVersion(e.target.value)} /></Label>
              <Button disabled={act.busy || !version || state.publishing || state.sending} onClick={() => void act.run(queue ? "builds_askToBuild" : "builds_startBuild", { key: id, revision, version }, "Build requested")}>{queue ? "Queue build" : "Build"}</Button>
            </div>
          )}
        </Card>
      )}
      {metadata.failure ? <Alert variant="destructive">{metadata.failure}</Alert> : null}
      {state.unsigned && !running && !state.waiting ? (
        <details>
          <summary className="cursor-pointer text-sm">Sign future Windows builds</summary>
          <Credentials id={id} info={info} act={act} />
        </details>
      ) : null}
      <StoreHistory info={info} />
      {metadata.lastRejectionReason ? <Alert variant="destructive">{metadata.lastRejectionReason}</Alert> : null}
      {matchesPackage ? <Distribution key={JSON.stringify([info.previewFile, info.storeFile, info.canPublish, info.eligibleTracks])} info={info} id={id} where={where} project={project} />
        : <Alert variant="info">The last package is from a different commit. Build this revision to preview or submit it.</Alert>}
      {installer ? <a href={installer.href} className="text-sm underline">Download build {state.download}</a> : null}
      {feed ? <div className="flex items-center gap-2 rounded-md bg-muted px-3 py-2">
        <span className="text-xs text-muted-foreground">Auto-update feed</span>
        <span className="min-w-0 flex-1 truncate font-mono text-xs">{feed.href}</span>
        <CopyButton value={feed.href} label="Copy feed URL" />
      </div> : null}
      {testers.length ? <p className="text-sm">Testers · {testers.join(", ")}</p> : null}
    </div>
  )
}

export function DeviceSessions({ where, project, target: key, act, name, stopping }: {
  readonly where: Where
  readonly name: string
  readonly project: ReleaseProject
  readonly target: TargetId
  readonly act: ShipAct
  readonly stopping: (session: string) => boolean
}) {
  const [revisionCheck, retry] = useReducer((previous: number) => previous + 1, 0)
  const live = useLive(where.runtime, `device/${where.viewer.id}/${project.org}/${project.project}/${key}/${revisionCheck}`, () => watchDevice(where.viewer.id, project, key))
  const { selected, revision, invalid } = studioSelection(where)
  const { device, target, action } = deviceTargets[key]
  const browser = device === "browser"
  const watch = !browser && selected && !invalid ? chatOf(project.org, project.project, selected) : undefined
  const frame = useFrame(where.runtime, watch, "missing")
  if (live.kind === "waiting") return <p role="status">Checking device availability…</p>
  if (live.kind !== "value" || !live.value || (!browser && !live.value.native)) return <Alert variant="destructive">
    Could not verify this device session. <Button size="sm" variant="outline" onClick={retry}>Check again</Button>
  </Alert>
  const { state, metadata, deviceConfigured, deviceAvailable, native, production } = live.value
  const thread = valueOf(frame)?.threads.find((row) => row.id === selected)
  const merged = thread?.merged ? thread.buildState?.sha : undefined
  const intended = revision ?? merged
  const resolving = watch && frame.kind === "waiting"
  const stale = invalid || (selected && (!merged || merged !== intended)) || (intended !== undefined && native?.revision !== intended)
  const matchesPackage = !native?.previewFile || native.previewFile.revision === (intended ?? native.revision)
  const previewFile = native?.previewFile
  const selection = browser ? production && { production } : previewFile && { previewFile }
  const canPreview = browser || (!resolving && !stale && matchesPackage)
  const rate = `${points(deviceCents(browser, devicePeriod(browser)))} per ${browser ? "hour" : "minute"}`
  const session = metadata.activeDeviceSessionId
  const stream = secureUrl(metadata.streamUrl)
  const web = secureUrl(live.value.browserUrl)
  const recording = state.keptRecordings > 0 ? secureUrl(metadata.lastRecordingUrl) : undefined
  const latest = state.device === "Ended" && metadata.recordingForLatest === true && !!recording
  const idleMinutes = Math.floor(state.idle / minuteSeconds)
  const ready = state.device === "NoDevice" || state.device === "Ended" || state.device === "Unavailable"
  const offer = ready && !state.paused && deviceConfigured && deviceAvailable && canPreview
  const launch = async () => {
    if (selection && !await act.run("builds_openDevice", { key, target, device, ...selection }, "Session requested")) retry()
  }
  return (
    <>
    {native && key !== "web" && key !== "pwa" ? resolving ? <p role="status">Checking the selected thread…</p>
      : stale ? <Alert variant="warn">This selection doesn’t match the checked main revision. <Link to={href("/:org/:project/ship/:target?", { ...project, target: key })}>Review current {name} build</Link></Alert>
      : <NativeTarget key={`${project.org}/${project.project}/${key}/${intended ?? ""}`} where={where} project={project} info={native} name={name} id={key} act={act} matchesPackage={matchesPackage} /> : null}
    <section aria-label="Try it" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>Device test</CardTitle>
        {state.device === "Live" && session ? (
          <Button size="sm" variant="destructive" disabled={stopping(session)} onClick={() => void act.run("builds_endRun", { key, session }, "Stop requested")}>Stop</Button>
        ) : offer && selection ? (
          <Button size="sm" variant="outline" disabled={act.busy} data-story={`spec/builds/index.md, "Story: Try it on a device I don't own"`} data-quint="openDevice" onClick={() => void launch()}>{action}</Button>
        ) : null}
      </div>
      {offer && !selection ? <Alert variant="warn">Could not verify the test version. <Button size="sm" variant="outline" onClick={retry}>Check again</Button></Alert> : null}
      {offer && selection ? <p className="break-all text-sm">
        {selection.production ? `Live release ${selection.production.version} · ${selection.production.sha.slice(0, 8)}`
          : `Build ${selection.previewFile.build} · ${selection.previewFile.appId} · SHA-256 ${selection.previewFile.sha256.slice(0, 12)}`}
      </p> : null}
      {deviceConfigured || !ready ? <p className="text-sm text-muted-foreground">{rate}, billed by the second for confirmed usage. Sessions end after {SESSION_IDLE_LIMIT} idle minutes.</p> : null}
      {state.paused ? <p>Device billing is paused. New sessions are disabled and live sessions incur no charge.</p>
        : ready && !deviceConfigured ? <p>{deviceConfigured === false ? "Remote testing is not configured for this target." : "Could not verify remote testing for this target."}</p>
        : ready && !deviceAvailable ? <p>{device === "browser" ? "Publish a live release before testing in a browser." : "Build this target before starting a device test."}</p>
        : null}
      <div role="status" className="text-sm">
        {state.device === "Starting" ? "Waiting for the device to start." : null}
        {state.device === "Live" && session ? <Badge variant={idleMinutes >= SESSION_IDLE_LIMIT - 2 ? "warning" : "info"} dot>Live · Idle {idleMinutes}m of {SESSION_IDLE_LIMIT}m</Badge> : null}
        {state.device === "Live" && !session ? <Alert variant="destructive">The session is live but its ID is missing. Refresh to stop it.</Alert> : null}
        {state.device === "Closing" ? "Stopping the session. Billing has stopped." : null}
        {state.device === "Ended" ? <span>Session ended.{metadata.lastDeviceSeconds !== undefined ? ` Confirmed usage · ${metadata.lastDeviceSeconds.toLocaleString("en-US")} seconds` : ""}</span> : null}
        {state.device === "Unavailable" ? "Session unavailable. You were not charged." : null}
      </div>
      {web ? <a href={web.href} target="_blank" rel="noopener noreferrer" className="text-sm underline">Open in this browser</a> : null}
      {stream && session && state.device === "Live" ? <a href={stream.href} target="_blank" rel="noopener noreferrer" className="text-sm underline">Open device preview</a> : null}
      {state.device === "Ended" && !latest ? <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>No recording confirmed for this session.</span>
        <Button size="sm" variant="outline" onClick={retry}>Check for recording</Button>
      </div> : null}
      {recording ? <a href={recording.href} target="_blank" rel="noopener noreferrer" className="text-sm underline">
        {latest ? "Watch latest recording" : "Watch saved recording"}
      </a> : null}
    </section>
    </>
  )
}
