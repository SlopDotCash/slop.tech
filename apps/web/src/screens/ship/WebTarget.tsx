// spec/hosting/index.md, "Story: Preview every change"; spec/hosting/index.md, "Story: Ship to production safely"; spec/hosting/index.md, "Story: Take it back"; spec/hosting/index.md, "Story: Use my own domain"; spec/hosting/index.md, "Story: Run a long-lived backend"; spec/chat/index.md, "Story: Talk to one chat per project"; spec/builds/index.md, "Story: Build for every screen"
import {
  Alert,
  Badge,
  Button,
  Card,
  CardFooter,
  CardTitle,
  CopyButton,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  Disclosure,
  Input,
  Label,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@repo/ui"
import { ModelPicker } from "../../ModelPicker.tsx"
import type { ProjectId, SurplusTier } from "@vc/kit"
import { useState } from "react"
import { beginPwaBuild, finishLaunch } from "../../drafts.vibe"
import { normalizePreviewUrl } from "../../frames.vibe"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { agoText, points, usd } from "../../money.ts"
import { confirmedRefusal, replyFailureMessage } from "../../projects.ts"
import { attempt } from "../../run.ts"
import { may } from "../../shell/may.ts"
import { meterOf, useFrame, valueOf } from "../../shell/watches.ts"
import { to, type Where } from "../../shell/where.ts"
import { buildSendInput } from "../chat/chatFrames.ts"
import { DomainRegistration } from "./DomainRegistration.tsx"
import { launchTool } from "../../transport.vibe"
import { type ShipAct, stateVariant, storageNames, type WebFrame } from "./frames.ts"
import { ProductionRelease } from "./ProductionRelease.tsx"
import { type DomainInfo, type HostingRelease, refreshHosting, releasePending, type ReleaseProject, watchHosting } from "./release.vibe"

function ReleaseHistory({ web, release, act, canApprove }: {
  readonly web?: WebFrame
  readonly release?: HostingRelease
  readonly act: ShipAct
  readonly canApprove: boolean
}) {
  const earlier = release?.history?.map(({ sha, version, storage }) => ({
    version, what: sha.slice(0, 12), storage, minutesAgo: undefined,
  })) ?? web?.deploys.filter((d) => !d.live && /^v?[1-9]\d*$/.test(d.v)).map((d) => ({
    ...d, version: Number(d.v.replace(/^v/, "")), storage: undefined,
  })) ?? []
  const current = release?.production?.version ?? Number(web?.production?.version.replace(/^v/, ""))
  const switchLabel = (version: number) => version > current ? "Roll forward" : "Roll back"
  const rollback = release?.rollback
  const switching = releasePending(release)
  if (!web?.previews.length && !rollback && earlier.length === 0) return null
  return (
    <section aria-label="Release history" className="flex flex-col gap-4">
      <Card className="gap-0 p-0">
        {rollback ? <Alert variant={rollback.status === "failed" ? "destructive" : undefined}>
          {rollback.status === "failed" ? "Could not confirm the switch to" : "Switching traffic to"} v{rollback.release.version} · {rollback.release.sha.slice(0, 12)}
          {rollback.release.storage ? ` · ${storageNames[rollback.release.storage]}` : null}
        </Alert> : null}
        {web?.previews.length ? <div className="px-4 pt-4 pb-2 text-sm font-medium text-muted-foreground">Previews</div> : null}
        {web?.previews.map((p) => {
          const previewHref = p.state === "ok" ? normalizePreviewUrl(p.url, undefined, window.location.hostname) : undefined
          return (
            <div key={p.version} className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-2.5 text-sm">
              <Badge variant={stateVariant[p.state]} dot>{p.version}</Badge>
              <span className="min-w-0 flex-1 truncate">{p.title}</span>
              {previewHref ? <a href={previewHref} target="_blank" rel="noopener noreferrer" className="truncate font-mono text-xs">{new URL(previewHref).host}</a> : null}
            </div>
          )
        })}
        {earlier.length > 0 ? <div className="border-t border-border px-4 pt-3 pb-2 text-sm text-muted-foreground first:border-t-0">
          <span className="font-medium">Earlier versions</span>
          {canApprove ? <p>Switching versions changes only the code. Data and migrations stay in place.</p> : null}
        </div> : null}
        {earlier.toSorted((a, b) => b.version - a.version).map((d) => (
          <div key={d.version} className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-2.5 text-sm">
            <span className="font-mono text-xs">v{d.version}</span>
            <span className="min-w-0 flex-1 truncate">{d.what}</span>
            {d.storage ? <span className="text-xs text-muted-foreground">{storageNames[d.storage]}</span> : null}
            {d.minutesAgo !== undefined ? <span className="text-xs text-muted-foreground">{agoText(d.minutesAgo)} ago</span> : null}
            {canApprove ? (
              <Button data-story='spec/hosting/index.md, "Story: Take it back"' data-quint="rollBack"
                size="sm" variant="ghost" aria-label={`${switchLabel(d.version)} to v${d.version}`} disabled={act.busy || switching || !Number.isSafeInteger(current) || release?.production?.status === "stopped" || web?.production?.state === "stopped"}
                onClick={() => void act.run("hosting_rollBack", { version: d.version, current }, `Requested v${d.version}. Customer data stays unchanged.`)}>
                {switchLabel(d.version)}
              </Button>
            ) : null}
          </div>
        ))}
      </Card>
    </section>
  )
}

function Domains({ where, project, info, production, canApprove, loading, managedDomains }: {
  readonly where: Where
  readonly project: ReleaseProject
  readonly info?: DomainInfo
  readonly production?: HostingRelease["production"]
  readonly managedDomains: boolean
  readonly canApprove: boolean
  readonly loading: boolean
}) {
  const [draft, setDraft] = useState<string>()
  const meter = valueOf(useFrame(where.runtime, may(where.orgFrame?.role, "topUp") ? meterOf(project.org) : undefined, "missing"))
  const registered = meter?.registration?.orders.find((order) => order.org === project.org && order.project === project.project &&
    !order.sandbox && order.status === "registered" && order.approvedAt && order.registrationCents && order.expiresOn &&
    Date.parse(order.expiresOn) > Date.now())
  const address = draft ?? registered?.hostname ?? ""
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState<DomainInfo>()
  const [removing, setRemoving] = useState<string>()
  const pending = busy || (info !== undefined && refreshing === info)
  const app = info?.app
  const current = app?.domain !== "NoDomain" ? app?.hostname
    : info?.customDomain?.status === "removing" ? info.customDomain.hostname : undefined
  const provider = info?.customDomain?.hostname === current ? info?.customDomain : undefined
  const connected = (app?.domain === "Serving" || app?.domain === "RenewalDue") && provider?.status === "active"
  const live = connected && !app.stopped && production?.status === "live"
  const quote = info?.quotes.domain
  const canAdd = production?.status === "live" && info?.customDomainsAvailable && !app?.paused && !app?.stopped && app?.domain === "NoDomain" && !app.hostname && !info.customDomain && quote
  const canRemove = canApprove && managedDomains && provider !== undefined && provider.status !== "removing"
  const hostname = address.trim().toLowerCase()
  const valid = hostname.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(hostname)
  const refresh = () => {
    setRefreshing(info)
    refreshHosting(project)
  }
  const change = async (command: { add: string; quotedMonthlyCents: number } | { remove: string }) => {
    setBusy(true)
    setError(undefined)
    const outcome = await attempt(where.runtime, "add" in command
      ? launchTool(where.viewer.id, "hosting_addDomain", { ...project, hostname: command.add, quotedMonthlyCents: command.quotedMonthlyCents })
      : launchTool(where.viewer.id, "hosting_removeDomain", { ...project, hostname: command.remove }))
    const failure = replyFailureMessage(outcome, "Could not confirm the domain change. Refresh to check its status.")
    setError(failure)
    if (failure === undefined) {
      setDraft("")
      setRefreshing(info)
    } else refresh()
    setRemoving(undefined)
    setBusy(false)
  }

  return (
    <section aria-label="Domains" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <CardTitle>Address</CardTitle>
        <Button size="sm" variant="outline" disabled={loading || pending} onClick={refresh}>{pending ? "Updating" : "Refresh"}</Button>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {current ? (
        <Card className="gap-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="break-all font-mono text-sm">{current}</span>
            <Badge variant={live ? "success" : provider?.status === "failed" ? "danger" : "warning"} dot>
              {live ? "Live" : connected && (app.stopped || production?.status === "stopped") ? "Production stopped" : provider?.status === "removing" ? "Removing" : provider?.status === "failed" ? "Verification failed"
                : provider?.status === "pending" ? "Waiting for DNS and certificate" : "Connection unconfirmed"}
            </Badge>
          </div>
          {provider?.error ? <Alert variant="destructive">{provider.error}</Alert> : null}
          {connected ? <p className="text-sm text-muted-foreground">{app.domain === "RenewalDue" ? "Certificate renewal is automatic. " : null}Keep the verification and routing records in DNS to maintain this connection.</p> : null}
          {!connected && provider && provider.status !== "removing" ? <>
            {provider.records.length > 0 ? <p className="text-sm">Add these records at your DNS provider, then refresh to see the latest verification.</p> : null}
            {provider.records.map((record) => (
              <dl key={JSON.stringify(record)} aria-label="DNS record to add" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-md bg-muted p-3 font-mono text-xs">
                <dt className="text-muted-foreground">Type</dt><dd>{record.type}</dd>
                <dt className="text-muted-foreground">Name</dt><dd className="break-all">{record.name}</dd>
                <dt className="text-muted-foreground">Value</dt>
                <dd className="flex items-center gap-2"><span className="break-all">{record.value}</span><CopyButton value={record.value} label={`Copy ${record.type} value for ${record.name}`} /></dd>
              </dl>
            ))}
            {provider.checkedAt !== undefined ? <p className="text-sm text-muted-foreground">Last checked {new Date(provider.checkedAt).toLocaleString()}</p> : null}
          </> : null}
          {canRemove ? (
            <div>
              <Button size="sm" variant="outline" disabled={pending} onClick={() => setRemoving(current)}>Remove domain</Button>
              <Dialog open={removing === current} onOpenChange={(open) => { if (!open) setRemoving(undefined) }}>
                <DialogContent>
                  <DialogTitle>Remove {current}?</DialogTitle>
                  <p>The app will stop serving here. The monthly hosting fee ends next month. Your domain registration stays with your registrar.</p>
                  <CardFooter>
                    <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
                    <Button variant="destructive" disabled={pending} onClick={() => void change({ remove: current })}>Confirm removal</Button>
                  </CardFooter>
                </DialogContent>
              </Dialog>
            </div>
          ) : null}
        </Card>
      ) : canApprove && canAdd ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid && !pending) void change({ add: hostname, quotedMonthlyCents: canAdd.quotedMonthlyCents })
          }}
        >
          <Label htmlFor="ship-domain">Link a domain you own</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input id="ship-domain" placeholder="www.example.com" className="min-w-48 flex-1 font-mono" value={address} disabled={pending}
              onChange={(e) => { setDraft(e.target.value); setError(undefined) }} />
            <Button type="submit" variant="outline" disabled={pending || !valid}>Add for {points(canAdd.quotedMonthlyCents)}/month</Button>
          </div>
          <p className="text-sm text-muted-foreground">{hostname && !valid ? "Enter a hostname like www.example.com, without a protocol or path." : "The hosting fee starts when the domain goes live and applies once per calendar month. Registration and renewal are separate."}</p>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">{loading ? "Loading domain" : !info ? "Could not load domain status."
          : info.app.paused ? "Resume builds to link a domain." : !canApprove ? "An owner or admin can link an existing domain."
          : managedDomains && !production ? "Publish this project to production before linking a domain."
          : "Domain linking is currently unavailable."}</p>
      )}
    </section>
  )
}

function RestorePoints({ web, act, canApprove }: { readonly web: WebFrame; readonly act: ShipAct; readonly canApprove: boolean }) {
  return (
    <section aria-label="Restore points" className="flex flex-col gap-3">
      <CardTitle>Restore points</CardTitle>
      <Card className="gap-0 p-0">
        {web.restorePoints.map((r) => (
          <div key={r.id} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-sm first:border-t-0">
            <span>{r.label}</span>
            <span className="text-xs text-muted-foreground">{agoText(r.minutesAgo)} ago</span>
            {canApprove ? <Button size="sm" variant="ghost" disabled={act.busy} onClick={() => void act.run("hosting_restoreToCopy", { point: Number(r.id.replace(/^rp/, "")) }, `Restoring ${r.label} to a copy`)}>Restore to a copy</Button> : null}
          </div>
        ))}
      </Card>
    </section>
  )
}

function Health({ web, canSeeUsage }: { readonly web: WebFrame; readonly canSeeUsage: boolean }) {
  const h = web.health
  return (
    <section aria-label="Health" className="flex flex-col gap-3 only:col-span-full">
      <CardTitle>Health</CardTitle>
      <div className="grid auto-cols-fr grid-flow-col gap-3">
        <Card className="gap-1 p-4"><span className="text-xs text-muted-foreground">Requests</span><strong className="text-xl tabular-nums">{h.requests.toLocaleString("en-US")}</strong></Card>
        <Card className="gap-1 p-4"><span className="text-xs text-muted-foreground">Errors</span><strong className={h.errors ? "text-xl text-destructive tabular-nums" : "text-xl tabular-nums"}>{h.errors}</strong></Card>
        {canSeeUsage && h.costCents !== undefined ? (
          <Card className="gap-1 p-4"><span className="text-xs text-muted-foreground">Cost</span><strong className="text-xl tabular-nums">{points(h.costCents)}</strong></Card>
        ) : null}
      </div>
      {h.logs.length > 0 ? (
        <Disclosure summary="Logs">
          <Table aria-label="Latest requests">
            <TableHeader>
              <TableRow><TableHead>At</TableHead><TableHead>Request</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Time</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {h.logs.map((l) => (
                <TableRow key={`${l.at}-${l.path}-${l.status}`}>
                  <TableCell className="font-mono text-xs text-muted-foreground">{l.at}</TableCell>
                  <TableCell className="font-mono text-xs">{l.verb} {l.path}</TableCell>
                  <TableCell><Badge variant={l.status >= 400 ? "danger" : "success"}>{l.status}</Badge></TableCell>
                  <TableCell className="text-right font-mono text-xs">{l.ms} ms</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Disclosure>
      ) : null}
    </section>
  )
}

export function WebTarget({ where, project, web, act, canApprove, canBuild }: {
  readonly where: Where
  readonly project: ReleaseProject
  readonly web?: WebFrame
  readonly act: ShipAct
  readonly canApprove: boolean
  readonly canBuild: boolean
}) {
  const scope = `${project.org}/${project.project}`
  const live = useLive(where.runtime, `hosting/${where.viewer.id}/${scope}`, () => watchHosting(where.viewer.id, project))
  const hosting = live.kind === "value" ? live.value : undefined
  const services = hosting?.services
  const awaitingMain = (hosting?.publication === "platform" || hosting?.publication === "platformAndCustom") && !hosting.release
  const candidate = hosting?.release?.candidate
  return (
    <div className="flex flex-col gap-8">
      <ProductionRelease
        key={JSON.stringify([where.route.query.toString(), candidate])}
        where={where} project={project} canApprove={canApprove} canBuild={canBuild} release={hosting?.release}
        previews={hosting?.previews ?? []} loading={live.kind === "waiting"} awaitingMain={awaitingMain}
      />
      {web?.production?.state === "stopped" ? <Alert variant="destructive">Production stopped · data, domains and secrets kept 30 days</Alert> : null}
      {canBuild ? <ReleaseHistory web={web} release={hosting?.release} act={act} canApprove={canApprove} /> : null}
      <DomainRegistration where={where} project={project} />
      <Domains where={where} project={project} canApprove={canApprove} info={hosting?.domain} production={hosting?.release?.production} loading={live.kind === "waiting"}
        managedDomains={hosting?.publication === "platformAndCustom"} />
      {canBuild ? (
        <Disclosure data-story='spec/hosting/index.md, "Story: Run a long-lived backend"' summary="Database and service fees">
          {services ? (
            <div className="flex flex-col gap-3 text-sm">
              {services.app.stopped ? <Alert variant="warn">Production is stopped.</Alert>
                : services.app.paused ? <Alert variant="warn">Builds are paused.</Alert> : null}
              <div className="grid gap-3 sm:grid-cols-2">
                {[services.quotes.postgres, services.quotes.service].map((quote) => {
                  const database = quote.resource === "PostgresFee"
                  const setup = database ? services.providerSetup?.postgres : services.providerSetup?.service
                  return (
                    <Card key={quote.resource} className="gap-2 p-4">
                      <CardTitle>{database ? "Database" : "Long-running service"}</CardTitle>
                      <p>{database
                        ? services.app.engine === "Postgres" ? "PostgreSQL requested" : "SQLite"
                        : services.app.service === "NoService" ? "Not requested" : services.app.service === "Asleep" ? "Sleep requested" : "Start requested"}</p>
                      {setup === "confirmed" ? <p>Railway confirmed setup.</p> : setup === "unconfirmed" ? (
                        <Alert variant="warn">Railway setup is unconfirmed. Check with support before requesting it again.</Alert>
                      ) : null}
                      <p>{database ? "Railway Postgres" : "Railway estimate"} · {points(quote.quotedMonthlyCents)} a month</p>
                      <p className="text-muted-foreground">{quote.vCPUs} vCPU · {quote.memoryGB} GB memory</p>
                      <p className="text-muted-foreground">{usd(quote.providerMonthlyCents)} provider cost before markup</p>
                      <p>{services.app.fees.includes(quote.resource) ? "Monthly fee accepted" : "Monthly fee not accepted"}</p>
                    </Card>
                  )
                })}
              </div>
              <p className="text-muted-foreground">The service estimate uses the starter Postgres size. Your fee depends on the resources you request. Usage is extra.</p>
              <p className="text-muted-foreground">Provider health is unavailable here. Viewing estimates accepts no fees and starts no services.</p>
            </div>
          ) : live.kind === "waiting" ? <p role="status">Loading service quotes…</p> : (
            <Alert variant="warn">Service settings and quotes are unavailable. <Button size="sm" variant="outline" onClick={() => refreshHosting(project)}>Retry</Button></Alert>
          )}
        </Disclosure>
      ) : null}
      {web ? (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <Health web={web} canSeeUsage={may(where.orgFrame?.role, "billing")} />
          {web.restorePoints.length ? <RestorePoints web={web} act={act} canApprove={canApprove} /> : null}
        </div>
      ) : null}
    </div>
  )
}

const pwaPrompt = "Make this web app installable while preserving its design. Add or verify the linked web app manifest, app icons and a service worker with an offline fallback. Cache only public static assets. Keep service worker registration out of shared previews. Test installation and offline behavior, and report anything you could not verify. Leave the changes for review without publishing."

export function PwaTarget({ where, project, canBuild }: { readonly where: Where; readonly project: ProjectId; readonly canBuild: boolean }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [tier, setTier] = useState<SurplusTier>("Normal")
  const start = async (button: HTMLButtonElement) => {
    if (!canBuild || busy) return
    setBusy(true)
    setError(undefined)
    const from = window.location.href
    const current = () => button.isConnected && window.location.href === from
    const intent = await attempt(where.runtime, beginPwaBuild(where.viewer.id, where.org, project, pwaPrompt, tier))
    if (intent.kind === "failed") {
      setError(intent.error ?? "Could not prepare the build. Try again.")
      setBusy(false)
      return
    }
    const { thread, clientId, key, saved } = intent.value
    const input = buildSendInput("chat_startThread", where.org, project, thread, "build", pwaPrompt, [], clientId, tier)
    const outcome = await attempt(where.runtime, launchTool(where.viewer.id, "chat_startThread", input, clientId))
    const accepted = outcome.kind === "ok" && outcome.value.kind === "done"
    if ((accepted && current()) || confirmedRefusal(outcome)) await attempt(where.runtime, finishLaunch(key, saved))
    setBusy(false)
    if (!accepted) {
      const retry = "Could not confirm the build. Try again to check the same thread."
      setError(replyFailureMessage(outcome, retry) ?? retry)
    } else if (current()) {
      navigate(to.chat(where.org, project, thread), { kept: { sentTurn: { text: pwaPrompt, tier, attachments: [] } } })
    }
  }
  return (
    <Card className="gap-3">
      <CardTitle>Installable web app</CardTitle>
      <p className="text-sm">Start a new Build thread to add or check the manifest, app icons and offline support. Review the changes in Chat, then merge and publish them at your existing web address.</p>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {canBuild ? (
        <div className="flex flex-wrap items-center gap-2">
          <ModelPicker runtime={where.runtime} tier={tier} disabled={busy} onChange={setTier} />
          <Button disabled={busy} loading={busy} onClick={(event) => void start(event.currentTarget)}>Start PWA build</Button>
        </div>
      ) : <p className="text-sm text-muted-foreground">Build access is required to start a thread.</p>}
    </Card>
  )
}
