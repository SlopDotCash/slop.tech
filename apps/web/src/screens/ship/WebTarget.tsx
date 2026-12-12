// spec/hosting/index.md, "Story: Preview every change"; spec/hosting/index.md, "Story: Ship to production safely"; spec/hosting/index.md, "Story: Take it back"; spec/hosting/index.md, "Story: Use my own domain"; spec/hosting/index.md, "Story: Run a long-lived backend"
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
import { useState } from "react"
import { normalizePreviewUrl } from "../../frames.vibe"
import { agoText, usd } from "../../money.ts"
import type { Where } from "../../shell/where.ts"
import { DomainRegistration } from "./DomainRegistration.tsx"
import { type ShipAct, stateVariant, type WebFrame } from "./frames.ts"
import { ProductionRelease } from "./ProductionRelease.tsx"
import type { ReleaseProject } from "./release.vibe"

const serviceNames = { postgres: "Railway Postgres", redis: "Railway Redis", service: "Long-running service" } as const

function ReleaseHistory({ web, act, canApprove }: { readonly web: WebFrame; readonly act: ShipAct; readonly canApprove: boolean }) {
  const earlier = web.deploys.filter((d) => !d.live)
  return (
    <section aria-label="Release history" className="flex flex-col gap-4">
      <Card className="gap-0 p-0">
        <div className="px-4 pt-4 pb-2 text-sm font-medium text-muted-foreground">Previews</div>
        {web.previews.length === 0 ? <p className="px-4 pb-4 text-sm text-muted-foreground">A merged thread's preview appears here.</p> : null}
        {web.previews.map((p) => {
          const previewHref = normalizePreviewUrl(p.url)
          return (
            <div key={p.version} className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-2.5 text-sm">
              <Badge variant={stateVariant[p.state]} dot>{p.version}</Badge>
              <span className="min-w-0 flex-1 truncate">{p.title}</span>
              {previewHref ? <a href={previewHref} target="_blank" rel="noopener noreferrer" className="truncate font-mono text-xs">{p.url}</a> : null}
            </div>
          )
        })}
        {earlier.length > 0 ? <div className="border-t border-border px-4 pt-3 pb-2 text-sm font-medium text-muted-foreground">Earlier</div> : null}
        {earlier.map((d) => (
          <div key={d.v} className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-2.5 text-sm">
            <span className="font-mono text-xs">{d.v}</span>
            <span className="min-w-0 flex-1 truncate">{d.what}</span>
            <span className="text-xs text-muted-foreground">{agoText(d.minutesAgo)} ago</span>
            {canApprove ? (
              <Button size="sm" variant="ghost" aria-label={`Roll back to ${d.v}`} disabled={act.busy} onClick={() => void act.run("hosting_rollBack", { version: d.v }, `Rolled back to ${d.v}`)}>
                Roll back
              </Button>
            ) : null}
          </div>
        ))}
      </Card>
    </section>
  )
}

function Domains({ web, act, canApprove }: { readonly web: WebFrame; readonly act: ShipAct; readonly canApprove: boolean }) {
  const [draft, setDraft] = useState("")
  return (
    <section aria-label="Domains" className="flex flex-col gap-3">
      <CardTitle>Address</CardTitle>
      {web.domains.map((d) => (
        <Card key={d.name} className="gap-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-sm">{d.name}</span>
            <div className="flex items-center gap-2">
              <Badge variant={d.state === "ok" ? "success" : "warning"} dot>{d.state === "ok" ? "Live" : "Waiting for DNS"}</Badge>
              {d.state === "wait" ? <Button size="sm" variant="outline" disabled={act.busy} onClick={() => void act.run("hosting_readHosting", { name: d.name }, `Checked ${d.name}`)}>Check now</Button> : null}
              {canApprove ? <Button size="sm" variant="ghost" aria-label={`Remove ${d.name}`} disabled={act.busy} onClick={() => void act.run("hosting_removeDomain", { name: d.name }, `Removed ${d.name}`)}>Remove</Button> : null}
            </div>
          </div>
          {d.state === "wait" ? (
            <dl aria-label="DNS record to add" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-md bg-muted p-3 font-mono text-xs">
              <dt className="text-muted-foreground">Type</dt><dd>CNAME</dd>
              <dt className="text-muted-foreground">Name</dt><dd className="truncate">{d.name}</dd>
              <dt className="text-muted-foreground">Value</dt>
              <dd className="flex items-center gap-2"><span className="truncate">{d.target}</span><CopyButton value={d.target} label="Copy value" /></dd>
            </dl>
          ) : null}
        </Card>
      ))}
      {canApprove ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const name = draft.trim().toLowerCase()
            if (name) void act.run("hosting_addDomain", { name }, `Added ${name}`).then((ok) => { if (ok) setDraft("") })
          }}
        >
          <div className="flex min-w-48 flex-1 flex-col gap-1.5">
            <Label htmlFor="ship-domain">Custom domain</Label>
            <Input id="ship-domain" placeholder="www.example.com" className="font-mono" value={draft} onChange={(e) => setDraft(e.target.value)} />
          </div>
          <Button type="submit" variant="outline" disabled={act.busy || !draft.trim()}>Add domain</Button>
        </form>
      ) : null}
    </section>
  )
}

function Data({ web, act, canApprove, canBuild }: { readonly web: WebFrame; readonly act: ShipAct; readonly canApprove: boolean; readonly canBuild: boolean }) {
  const [quote, setQuote] = useState<WebFrame["services"][number] | undefined>(undefined)
  return (
    <section aria-label="Data and services" className="flex flex-col gap-3">
      <CardTitle>Data and services</CardTitle>
      <Card className="gap-0 p-0">
        {web.restorePoints.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No restore points yet.</p> : null}
        {web.restorePoints.map((r) => (
          <div key={r.id} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-sm first:border-t-0">
            <span>{r.label}</span>
            <span className="text-xs text-muted-foreground">{agoText(r.minutesAgo)} ago</span>
            {canApprove ? <Button size="sm" variant="ghost" disabled={act.busy} onClick={() => void act.run("hosting_restoreToCopy", { point: r.id }, `Restoring ${r.label} to a copy`)}>Restore to a copy</Button> : null}
          </div>
        ))}
      </Card>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {web.services.map((s) => (
          <Card key={s.kind} className="gap-2 p-4">
            <span className="text-sm font-medium">{serviceNames[s.kind]}</span>
            <span className="text-xs text-muted-foreground">{usd(s.monthCents)} a month</span>
            {s.state === "on" ? <Badge variant="success" dot className="w-fit">Running</Badge> : canBuild ? (
              <Button size="sm" variant="outline" onClick={() => setQuote(s)}>Start</Button>
            ) : null}
          </Card>
        ))}
      </div>
      <Dialog open={quote !== undefined} onOpenChange={(open) => { if (!open) setQuote(undefined) }}>
        <DialogContent>
          <DialogTitle>Start {quote ? serviceNames[quote.kind] : ""}</DialogTitle>
          <p className="text-sm text-muted-foreground">Billed at {quote ? usd(quote.monthCents) : ""} a month on top of usage, until it is stopped.</p>
          <CardFooter>
            <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
            <Button
              disabled={act.busy}
              onClick={() => {
                if (!quote) return
                const kind = quote.kind
                void act.run(kind === "postgres" ? "hosting_askForPostgres" : "hosting_startService", { kind }, `${serviceNames[kind]} starting`).then(() => setQuote(undefined))
              }}
            >
              Start for {quote ? usd(quote.monthCents) : ""} a month
            </Button>
          </CardFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}

function Health({ web }: { readonly web: WebFrame }) {
  const h = web.health
  return (
    <section aria-label="Health" className="flex flex-col gap-3">
      <CardTitle>Last 7 days</CardTitle>
      <div className="grid grid-cols-3 gap-3">
        <Card className="gap-1 p-4"><span className="text-xs text-muted-foreground">Requests</span><strong className="text-xl tabular-nums">{h.requests.toLocaleString("en-US")}</strong></Card>
        <Card className="gap-1 p-4"><span className="text-xs text-muted-foreground">Errors</span><strong className={h.errors ? "text-xl text-destructive tabular-nums" : "text-xl tabular-nums"}>{h.errors}</strong></Card>
        <Card className="gap-1 p-4"><span className="text-xs text-muted-foreground">Cost</span><strong className="text-xl tabular-nums">{usd(h.costCents)}</strong></Card>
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
  return (
    <div className="flex flex-col gap-8">
      <ProductionRelease key={`${project.org}/${project.project}`} where={where} project={project} canApprove={canApprove} canBuild={canBuild} />
      <DomainRegistration key={`registrar/${project.org}/${project.project}/${where.viewer.id}`} where={where} project={project} />
      {web?.production?.state === "stopped" ? <Alert variant="destructive">Production stopped · data, domains and secrets kept 30 days</Alert> : null}
      {web ? <>
        <ReleaseHistory web={web} act={act} canApprove={canApprove} />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <div className="flex flex-col gap-8">
            <Health web={web} />
          </div>
          <div className="flex flex-col gap-8">
            <Domains web={web} act={act} canApprove={canApprove} />
            <Data web={web} act={act} canApprove={canApprove} canBuild={canBuild} />
          </div>
        </div>
      </> : null}
    </div>
  )
}

export function PwaTarget({ pwa, act, canBuild }: { readonly pwa: { readonly installable: boolean; readonly manifestUrl: string }; readonly act: ShipAct; readonly canBuild: boolean }) {
  return (
    <Card className="gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>Installable web app</CardTitle>
        <Badge variant={pwa.installable ? "success" : "neutral"} dot>{pwa.installable ? "Installable" : "Not installable yet"}</Badge>
      </div>
      <span className="font-mono text-xs text-muted-foreground">{pwa.manifestUrl}</span>
      {!pwa.installable && canBuild ? (
        <div>
          <Button disabled={act.busy} onClick={() => void act.run("builds_addTarget", { target: "pwa" }, "Adding a manifest and service worker")}>Make it installable</Button>
        </div>
      ) : null}
    </Card>
  )
}
