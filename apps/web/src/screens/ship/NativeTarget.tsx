// spec/builds/index.md, "Story: Build for every screen"; spec/builds/index.md, "Story: Reach the store"; spec/builds/index.md, "Story: Try it on a device I don't own"
import {
  Alert,
  Badge,
  Button,
  Card,
  CardTitle,
  CopyButton,
  FileUpload,
  Input,
  Label,
} from "@repo/ui"
import { machineHourlyCents, minuteSeconds, nativeMinuteCents, price, smallHourlyMillicents } from "@vc/billing"
import { useState } from "react"
import { useLive } from "../../live.ts"
import { usd } from "../../money.ts"
import type { AppRuntime } from "../../shell/watches.ts"
import { watchDevice } from "./device.vibe"
import {
  type BuildRow,
  deviceTargets,
  type NeedRow,
  secureUrl,
  SESSION_IDLE_LIMIT,
  type ShipAct,
  stateVariant,
  storeNames,
  type TargetFrame,
  type TargetId,
  toBase64,
} from "./frames.ts"
import type { ReleaseProject } from "./release.vibe"

function Need({ target, need, act, canBuild }: { readonly target: TargetFrame["id"]; readonly need: NeedRow; readonly act: ShipAct; readonly canBuild: boolean }) {
  const upload = async (files: ReadonlyArray<File>) => {
    const file = files[0]
    if (!file) return
    const contentBase64 = await toBase64(file)
    await act.run("builds_addKey", { target, need: need.id, fileName: file.name, contentBase64 }, `${need.label} uploaded`)
  }
  return (
    <li className="flex flex-col gap-2 border-t border-border px-4 py-3 first:border-t-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm">
          <Badge variant={need.done ? "success" : "neutral"} dot>{need.done ? "done" : "to do"}</Badge>
          {need.label}
        </span>
        {need.reused ? <Badge variant="info">Reused from your organization</Badge> : null}
      </div>
      {!need.done && canBuild && need.upload ? (
        <FileUpload accept={need.upload} label={`Choose ${need.upload} file for ${need.label}`} hint="Stored encrypted. Never shown again." onFilesChange={(files) => void upload(files)} disabled={act.busy} />
      ) : null}
      {!need.done && canBuild && !need.upload ? (
        <div className="flex flex-wrap items-center gap-2">
          {need.link ? <a href={`https://${need.link}`} target="_blank" rel="noopener noreferrer" className="text-sm">{need.link.split("/")[0]}</a> : null}
          <Button size="sm" variant="ghost" disabled={act.busy} onClick={() => void act.run("builds_completeItem", { target, need: need.id }, `${need.label} marked done`)}>Mark done</Button>
        </div>
      ) : null}
    </li>
  )
}

const buildWord = (b: BuildRow, target: TargetFrame["id"]) => {
  if (b.rejected) return `Rejected · ${b.rejected}`
  if (b.review && (target === "ios" || target === "android")) return `In ${storeNames[target].review}`
  if (b.live) return `Live on ${b.live}`
  if (b.released) return "Public download"
  if (b.track) return `In ${b.track}`
  return b.step
}

function Builds({ frame }: { readonly frame: TargetFrame }) {
  if (frame.builds.length === 0) return null
  return (
    <section aria-label="Builds" className="flex flex-col gap-2">
      <CardTitle>Builds</CardTitle>
      <Card className="gap-0 p-0">
        {frame.builds.map((b) => (
          <div key={b.n} className="flex items-center gap-3 border-t border-border px-4 py-2.5 text-sm first:border-t-0">
            <Badge variant={b.rejected ? "danger" : stateVariant[b.state]} dot>Build {b.n}</Badge>
            <span className="min-w-0 flex-1 truncate">{buildWord(b, frame.id)}</span>
          </div>
        ))}
      </Card>
    </section>
  )
}

function Testers({ frame, act, canBuild }: { readonly frame: TargetFrame; readonly act: ShipAct; readonly canBuild: boolean }) {
  const [email, setEmail] = useState("")
  if (frame.id !== "ios" && frame.id !== "android") return null
  return (
    <section aria-label="Testers" className="flex flex-col gap-2">
      <CardTitle>{storeNames[frame.id].track} testers</CardTitle>
      {frame.testers.length === 0 ? <p className="text-sm text-muted-foreground">No testers yet.</p> : (
        <ul className="flex flex-wrap gap-2">{frame.testers.map((t) => <li key={t}><Badge variant="neutral">{t}</Badge></li>)}</ul>
      )}
      {canBuild ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const typed = email.trim()
            if (typed) void act.run("builds_inviteTester", { target: frame.id, email: typed }, `Invited ${typed}`).then((ok) => { if (ok) setEmail("") })
          }}
        >
          <div className="flex min-w-48 flex-1 flex-col gap-1.5">
            <Label htmlFor={`tester-${frame.id}`}>Invite a tester</Label>
            <Input id={`tester-${frame.id}`} type="email" placeholder="tester@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <Button type="submit" variant="outline" disabled={act.busy || !email.trim()}>Invite</Button>
        </form>
      ) : null}
    </section>
  )
}

function Primary({ frame, act, canBuild, canApprove }: { readonly frame: TargetFrame; readonly act: ShipAct; readonly canBuild: boolean; readonly canApprove: boolean }) {
  if (!canBuild) return null
  const todo = frame.needs.find((n) => !n.done)
  if (todo) return <Badge variant="warning" dot>Your part: {todo.label}</Badge>
  if (frame.builds.some((b) => b.state === "run")) return <Badge variant="info" dot>Building</Badge>
  const newest = frame.builds.find((b) => b.state === "ok")
  const build = <Button variant={newest ? "outline" : "primary"} disabled={act.busy} onClick={() => void act.run("builds_startBuild", { target: frame.id }, "Build started")}>Build</Button>
  const id = frame.id
  if (id === "macos" || id === "windows") {
    if (newest && !newest.released && canApprove) {
      return <div className="flex gap-2">{build}<Button disabled={act.busy} onClick={() => void act.run("builds_publishDownload", { target: id, build: newest.n }, `Build ${newest.n} released`)}>Release download</Button></div>
    }
    return build
  }
  const store = storeNames[id].store
  if (newest && !newest.live && !newest.review) {
    return (
      <div className="flex gap-2">
        {build}
        <Button disabled={act.busy} onClick={() => void act.run("builds_submitForReview", { target: id, build: newest.n }, `Build ${newest.n} submitted to ${store}`)}>
          {newest.rejected ? "Submit again" : `Submit to ${store}`}
        </Button>
      </div>
    )
  }
  return build
}

export function NativeTarget({ frame, name, act, canBuild, canApprove }: { readonly frame: TargetFrame; readonly name: string; readonly act: ShipAct; readonly canBuild: boolean; readonly canApprove: boolean }) {
  const rejected = frame.builds.find((b) => b.rejected)
  const done = frame.needs.filter((n) => n.done).length
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{name}</h2>
        <Primary frame={frame} act={act} canBuild={canBuild} canApprove={canApprove} />
      </div>
      {rejected && !frame.builds.some((b) => b.review) ? <Alert variant="destructive">Build {rejected.n} was rejected: {rejected.rejected}</Alert> : null}
      {frame.needs.length > 0 ? (
        <section aria-label="Your part" className="flex flex-col gap-2">
          <CardTitle>Your part · {done} of {frame.needs.length} done</CardTitle>
          <Card className="p-0">
            <ul>{frame.needs.map((n) => <Need key={n.id} target={frame.id} need={n} act={act} canBuild={canBuild} />)}</ul>
          </Card>
        </section>
      ) : null}
      {frame.feedUrl ? (
        <div className="flex items-center gap-2 rounded-md bg-muted px-3 py-2">
          <span className="text-xs text-muted-foreground">Auto-update feed</span>
          <span className="min-w-0 flex-1 truncate font-mono text-xs">{frame.feedUrl}</span>
          <CopyButton value={frame.feedUrl} label="Copy feed URL" />
        </div>
      ) : null}
      <Testers frame={frame} act={act} canBuild={canBuild} />
      <Builds frame={frame} />
    </div>
  )
}

export function DeviceSessions({ runtime, project, target: key, act }: {
  readonly runtime: AppRuntime
  readonly project: ReleaseProject
  readonly target: TargetId
  readonly act: ShipAct
}) {
  const live = useLive(runtime, `device/${project.org}/${project.project}/${key}`, () => watchDevice(project, key))
  if (live.kind === "waiting") return <p role="status">Checking device availability…</p>
  if (live.kind !== "value" || !live.value) return <Alert variant="destructive">Could not verify this device session. Refresh to try again.</Alert>
  const { state, metadata, deviceAvailable } = live.value
  const { device, target, action } = deviceTargets[key]
  const rate = device === "browser" ? `${usd(machineHourlyCents(smallHourlyMillicents))} per hour` : `${usd(price(nativeMinuteCents, "Building"))} per minute`
  const session = metadata.activeDeviceSessionId
  const recording = state.keptRecordings > 0 ? secureUrl(metadata.lastRecordingUrl) : undefined
  const idleMinutes = Math.floor(state.idle / minuteSeconds)
  const ready = state.device === "NoDevice" || state.device === "Ended" || state.device === "Unavailable"
  return (
    <section aria-label="Try it" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>Device test</CardTitle>
        {state.device === "Live" && session ? (
          <Button size="sm" variant="destructive" disabled={act.busy} onClick={() => void act.run("builds_endRun", { key, session }, "Stop requested")}>Stop</Button>
        ) : ready && !state.paused && deviceAvailable ? (
          <Button size="sm" variant="outline" disabled={act.busy} onClick={() => void act.run("builds_openDevice", { key, target, device }, "Session requested")}>{action}</Button>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">{rate}, billed by the second for confirmed usage. Sessions end after {SESSION_IDLE_LIMIT} idle minutes.</p>
      {state.paused ? <p>Builds are paused. New sessions are disabled and live sessions incur no charge.</p>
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
      {recording ? <a href={recording.href} target="_blank" rel="noopener noreferrer" className="text-sm underline">Watch latest recording</a> : null}
    </section>
  )
}
