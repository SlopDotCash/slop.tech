// spec/identity/index.md, "Story: Answer a support question"; spec/identity/index.md, "Story: Suspend an organization"; spec/billing/index.md, "Story: Watch each organization's margin"; spec/keys/index.md, "Story: Issue and revoke keys"; spec/containers/index.md, "Story: Clean up after me"
import {
  Alert,
  Badge,
  Button,
  Card,
  CardTitle,
  EmptyState,
  Input,
  Select,
  SelectOption,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@repo/ui"
import { ids, type OrgId, type Orphan, StaffLogCategory, type StaffLogQuery } from "@vc/kit"
import { InviteAction } from "@vc/billing"
import { Schema, Stream } from "effect"
import { useState } from "react"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { points, usd } from "../../money.ts"
import { attempt } from "../../run.ts"
import { deleteOrphan, openSupportView, staffInvites, staffLogs, staffOrganizations, staffOrphans, staffSuspension } from "../../session.vibe"
import type { Self } from "../../shell/Account.tsx"
import { PersonShell } from "../../shell/Shell.tsx"
import { to, useStaffAccess } from "../../shell/where.ts"
import { NotFound, PublicLayout } from "../public/PublicLayout.tsx"
import { FreeAllowance } from "../billing/FreeAllowance.tsx"
import { ProjectGrid } from "../projects/ProjectsScreen.tsx"
import { pageSize, supportProjectLimit, type InviteRequest, type SupportSummary, type Suspension, type Visit } from "./directory.vibe"

const sections = [["organizations", "Organizations"], ["keys", "Discounts"], ["logs", "Logs"], ["cleanup", "Cleanup"]] as const
const amount = (cents?: number) => cents === undefined ? "Unavailable" : usd(cents)
const suspensionStatus = (suspended?: boolean) => suspended === undefined ? "Status unavailable" : suspended ? "Suspended" : "Not suspended"

function Summary({ summary, older, page, customer, toggle }: {
  readonly summary: SupportSummary
  readonly older: () => void
  readonly page: (offset: number) => void
  readonly customer: boolean
  readonly toggle: () => void
}) {
  const offset = summary.projectOffset ?? 0
  const projectPages = offset || summary.projectsTruncated ? (
    <div className="flex flex-wrap items-center gap-2">
      {offset ? <Button variant="outline" size="sm" onClick={() => page(offset - supportProjectLimit)}>Previous projects</Button> : null}
      {summary.projectsTruncated ? <Button variant="outline" size="sm" onClick={() => page(offset + supportProjectLimit)}>Next projects</Button> : null}
    </div>
  ) : null
  return (
    <>
      <Alert variant="info">Support view · read-only for {summary.name}</Alert>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">This visit is recorded in the organization’s Activity.</p>
        <Button size="sm" variant="outline" onClick={toggle}>{customer ? "Back to usage" : "View as customer"}</Button>
      </div>
      {customer ? (
        <>
          <h2 className="text-2xl font-semibold">{summary.name}</h2>
          {summary.suspended ? <Alert variant="warn">This workspace is suspended.</Alert> : null}
          <dl className="grid grid-cols-[1fr_auto] gap-2 text-sm tabular-nums">
            <FreeAllowance freePromptsUsed={summary.freePromptsUsed} freeSecondsUsed={summary.freeSecondsUsed} />
          </dl>
          {summary.projects.length ? <ProjectGrid projects={summary.projects} stopped={summary.stopped} /> : <p>No projects</p>}
          {projectPages}
        </>
      ) : <>
      <Card className="gap-3">
        <CardTitle>{summary.name}</CardTitle>
        <Badge variant={summary.suspended ? "warning" : "neutral"} className="w-fit">{suspensionStatus(summary.suspended)}</Badge>
        <dl className="grid grid-cols-2 gap-2 text-sm tabular-nums">
          <dt className="text-muted-foreground">Workspace plan</dt><dd>{summary.plan ?? "Unavailable"}</dd>
          <dt className="text-muted-foreground">Builders</dt><dd>{summary.builders}</dd>
          <dt className="text-muted-foreground">Plan charges</dt><dd>{amount(summary.planChargedCents)}</dd>
          {summary.pointPackCents ? <><dt className="text-muted-foreground">Point packs</dt><dd>{amount(summary.pointPackCents)}</dd></> : null}
          <dt className="text-muted-foreground">Usage paid from wallet</dt><dd>{amount(summary.cashSpentCents)}</dd>
          <dt className="text-muted-foreground">Paid this month</dt><dd>{amount(summary.billCents)}</dd>
        </dl>
      </Card>
      <Card className="gap-3">
        <CardTitle>Projects</CardTitle>
        {summary.projects.length === 0 ? <p className="text-sm text-muted-foreground">No projects</p> : (
          <>
            {!offset && summary.projectsTruncated !== false && summary.projects.length === supportProjectLimit ?
              <p className="text-sm text-muted-foreground">Showing the {supportProjectLimit} most recently updated projects.</p> : null}
            <ul aria-label="Projects" className="max-h-80 divide-y divide-border overflow-y-auto text-sm">
              {summary.projects.map(({ id, name, usage, leases }) => (
                <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span className="font-medium wrap-anywhere">{name}</span>
                  {leases !== undefined ? <span className="text-muted-foreground">{leases} active {leases === 1 ? "lease" : "leases"}</span> : null}
                  {usage ? <span className="text-muted-foreground tabular-nums">
                    {usage.prompts} prompts · {usage.calls} model calls · {usage.tokens.toLocaleString()} tokens · {Math.floor(usage.seconds / 60)}m {usage.seconds % 60}s compute · {points(usage.charged)}
                  </span> : <span className="text-muted-foreground">No usage recorded</span>}
                </li>
              ))}
            </ul>
          </>
        )}
        {projectPages}
      </Card>
      <Card className="gap-3">
        <CardTitle>Activity</CardTitle>
        {summary.activity.length === 0 ? <p className="text-sm text-muted-foreground">No recent activity</p> : (
          <ol className="flex flex-col gap-3 text-sm">
            {summary.activity.map((entry) => (
              <li key={entry.id} className="flex flex-wrap justify-between gap-2">
                <span className="break-words">{entry.summary}</span>
                <time className="text-muted-foreground" dateTime={new Date(entry.occurredAt).toISOString()}>{new Date(entry.occurredAt).toLocaleString()}</time>
              </li>
            ))}
          </ol>
        )}
        {summary.older ? <Button className="self-start" variant="outline" size="sm" onClick={older}>Older activity</Button> : null}
      </Card>
      </>}
    </>
  )
}

function ManageAccess({ self, action, close }: {
  readonly self: Self
  readonly action: Suspension
  readonly close: (error?: string) => void
}) {
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const suspend = action.kind === "suspend"
  const title = suspend ? "Suspend organization" : "Reinstate organization"
  const submit = async () => {
    if (busy || !name.trim() || name !== action.name) return
    setBusy(true)
    const outcome = await attempt(self.runtime, staffSuspension(self.viewer.id, action, ids.make("IdemKey")))
    if (outcome.kind === "ok") close()
    else close(outcome.error?.reason === "changed" ? "Organization details changed. Review the current status."
      : "Could not confirm the change. Check the current status before trying again.")
  }
  return (
    <Card className="max-w-lg gap-4">
      <CardTitle>{title}</CardTitle>
      <p className="text-sm">{suspend ? "Running work stops and new builds are blocked. Members can still read and pay."
        : "Members can start work again. Stopped builds stay stopped."}</p>
      <p className="break-all font-mono text-xs text-muted-foreground">{action.org}</p>
      <label className="grid gap-2 text-sm">
        <span>Type <strong className="wrap-anywhere"><bdi>{action.name}</bdi></strong> to confirm</span>
        <Input autoComplete="off" value={name} disabled={busy} onChange={(event) => setName(event.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button variant={suspend ? "destructive" : "primary"} disabled={busy || !name.trim() || name !== action.name} loading={busy} onClick={() => void submit()}>{title}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => close()}>Cancel</Button>
      </div>
    </Card>
  )
}

function Directory({ self, offset, page, query, search, open }: {
  readonly self: Self
  readonly offset: number
  readonly page: (offset: number) => void
  readonly query: string
  readonly search: (query: string) => void
  readonly open: (org: OrgId) => void
}) {
  const [retry, setRetry] = useState(false)
  const [draft, setDraft] = useState(query)
  const [action, setAction] = useState<Suspension>()
  const [error, setError] = useState<string>()
  const person = self.viewer.id
  const result = useLive(self.runtime, `staff/orgs/${person}/${offset}/${retry}/${query}`, () => Stream.fromEffect(staffOrganizations(person, offset, query)))
  if (result.kind === "waiting") return <div role="status" aria-label="Loading organizations"><Skeleton className="h-28" /></div>
  if (result.kind === "failed") return result.error?.reason === "denied" ? <NotFound viewer={self.viewer} /> : (
    <EmptyState title="Could not load organizations">
      <Button onClick={() => setRetry(!retry)}>Try again</Button>
      {query ? <Button variant="ghost" onClick={() => search("")}>Clear search</Button> : null}
    </EmptyState>
  )
  if (action) return <ManageAccess self={self} action={action} close={(reason) => {
    setAction(undefined)
    setError(reason)
    setRetry(!retry)
  }} />
  const { rows, more } = result.value
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <form role="search" className="flex flex-wrap items-center gap-2" onSubmit={(event) => {
          event.preventDefault()
          search(draft.trim())
        }}>
          <Input aria-label="Find an organization" type="search" placeholder="Name, slug or organization ID" maxLength={200} value={draft} onChange={(event) => setDraft(event.target.value)} className="max-w-xs" />
          <Button type="submit" size="sm" disabled={query === draft.trim() && !offset}>Search</Button>
          {query ? <Button type="button" variant="ghost" size="sm" onClick={() => search("")}>Clear search</Button> : null}
        </form>
        <Button variant="outline" size="sm" onClick={() => setRetry(!retry)}>Refresh</Button>
      </div>
      {error ? <Alert variant="warn">{error}</Alert> : null}
      {query ? <p role="status" className="text-sm wrap-anywhere">Results for “<bdi>{query}</bdi>”</p> : null}
      {rows.length === 0 ? <EmptyState title={query ? "No matching organizations" : "No organizations found"} /> : (
        <>
          <p className="text-sm text-muted-foreground">This month · Lowest known margin first</p>
          <Card className="overflow-x-auto p-0">
            <Table aria-label="Organizations margin table">
              <TableHeader>
                <TableRow>
                  <TableHead>Organization</TableHead>
                  <TableHead className="text-right">Builders</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                  <TableHead className="text-right">Provider cost</TableHead>
                  <TableHead className="text-right">Margin</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <div className="font-medium">{row.name}</div>
                      <div className="text-xs text-muted-foreground">{row.slug} · {suspensionStatus(row.suspended)}</div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{row.builders}</TableCell>
                    <TableCell className="text-right tabular-nums">{amount(row.revenueCents)}</TableCell>
                    <TableCell className="text-right tabular-nums">{amount(row.costCents)}</TableCell>
                    <TableCell className={row.marginCents !== undefined && row.marginCents < 0 ? "text-right font-medium text-destructive tabular-nums" : "text-right tabular-nums"}>{amount(row.marginCents)}</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="ghost" aria-label={`Open ${row.name} read-only`} onClick={() => open(row.id)}>Open read-only</Button>
                      {row.suspended !== undefined ? (
                        <Button size="sm" variant="outline" aria-label={`Manage access for ${row.name}`}
                          onClick={() => setAction({ org: row.id, name: row.name, kind: row.suspended ? "reinstate" : "suspend" })}>Manage access</Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
      {offset > 0 || more ? (
        <nav aria-label="Organization pages" className="flex items-center justify-end gap-3 text-sm">
          <Button size="sm" variant="outline" disabled={offset === 0} onClick={() => page(offset - pageSize)}>Previous</Button>
          Page {offset / pageSize + 1}
          <Button size="sm" variant="outline" disabled={!more} onClick={() => page(offset + pageSize)}>Next</Button>
        </nav>
      ) : null}
    </div>
  )
}

type Review =
  | { readonly kind: "pending" | "failed"; readonly visit: Visit; readonly prior?: SupportSummary }
  | { readonly kind: "opened"; readonly summary: SupportSummary; readonly org: OrgId }
  | { readonly kind: "denied" }
  | { readonly kind: "changed" }

function Cleanup({ self }: { readonly self: Self }) {
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState<Orphan>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const person = self.viewer.id
  const result = useLive(self.runtime, `staff/orphans/${person}/${revision}`, () => staffOrphans(person))
  if (result.kind === "failed" && result.error?.reason === "denied") return <NotFound viewer={self.viewer} />
  const refresh = (message?: string) => {
    setSelected(undefined)
    setError(message)
    setRevision((value) => value + 1)
  }
  const remove = async () => {
    if (busy || !selected || result.kind !== "value" || result.refreshing || !result.value.includes(selected)) return
    setBusy(true)
    const outcome = await attempt(self.runtime, deleteOrphan(person, selected))
    setBusy(false)
    refresh(outcome.kind === "ok" ? undefined : outcome.error?.reason === "changed"
      ? "The sandbox changed. Review the latest inventory."
      : "Could not confirm deletion. Check the latest inventory before trying again.")
  }
  return (
    <section data-story='spec/containers/index.md, "Story: Clean up after me"' data-quint="sweepProvider" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Stopped sandboxes</h2>
          <p className="text-sm text-muted-foreground">Unowned for at least 24 hours.</p>
        </div>
        <Button size="sm" variant="outline" disabled={busy || result.kind === "waiting"} onClick={() => refresh()}>Refresh</Button>
      </div>
      {error ? <Alert variant="warn">{error}</Alert> : null}
      {result.kind === "failed" ? <EmptyState title="Could not verify provider inventory" />
        : result.kind === "waiting" || result.refreshing ? <div role="status" aria-label="Checking provider inventory"><Skeleton className="h-20" /></div>
        : !result.value.length ? <EmptyState title="No sandboxes to clean up" /> : (
          <ul className="divide-y divide-border text-sm">
            {result.value.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-3 py-4">
                <div className="min-w-0 grow wrap-anywhere">
                  <p className="font-medium">Boat sandbox <code>{row.id}</code></p>
                  <p className="text-xs text-muted-foreground">Organization <code>{row.org}</code> · Project <code>{row.project}</code></p>
                </div>
                <span className="tabular-nums">Unowned for {row.hours} hours · {usd(row.costCents)} spent</span>
                {selected === row ? (
                  <div className="flex w-full flex-wrap items-center gap-2" role="group" aria-label={`Confirm deletion of ${row.id} from ${row.org} / ${row.project}`}>
                    <p className="grow">This permanently deletes the sandbox and its files.</p>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => setSelected(undefined)}>Cancel</Button>
                    <Button size="sm" variant="destructive" data-story='spec/containers/index.md, "Story: Clean up after me"' data-quint="sweepProvider"
                      disabled={busy} loading={busy} onClick={() => void remove()}>Delete at provider</Button>
                  </div>
                ) : <Button size="sm" variant="outline" aria-label={`Delete sandbox ${row.id}`} disabled={busy} onClick={() => { setError(undefined); setSelected(row) }}>Delete…</Button>}
              </li>
            ))}
          </ul>
        )}
    </section>
  )
}

function Logs({ self }: { readonly self: Self }) {
  const [query, setQuery] = useState<typeof StaffLogQuery.Type>({})
  const [revision, setRevision] = useState(0)
  const [scope, setScope] = useState<string>()
  const person = self.viewer.id
  const result = useLive(self.runtime, `staff/logs/${person}/${revision}/${JSON.stringify(query)}`, () => staffLogs(person, query))
  if (result.kind === "failed" && result.error?.reason === "denied") return <NotFound viewer={self.viewer} />
  const filter = (fields: typeof StaffLogQuery.Type) => setQuery({ ...query, ...fields, before: undefined })
  const reset = () => {
    setQuery({})
    setScope(undefined)
    setRevision((current) => current + 1)
  }
  const date = (at: number | undefined) => at === undefined ? "" : new Date(at).toISOString().slice(0, 10)
  return (
    <section aria-label="Logs" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="grid gap-1">Category
          <Select aria-label="Category" value={query.category ?? "all"} onValueChange={(category) => filter({ category: Schema.is(StaffLogCategory)(category) ? category : undefined })}>
            <SelectOption value="all">All events</SelectOption>
            {StaffLogCategory.literals.map((category) => <SelectOption key={category} value={category}>{category.charAt(0).toUpperCase() + category.slice(1)}</SelectOption>)}
          </Select>
        </label>
        <label className="grid gap-1">From (UTC)
          <Input type="date" value={date(query.from)} max={date(query.through) || "9999-12-31"} min="1970-01-01"
            onChange={({ target }) => { if (target.validity.valid) filter({ from: target.value ? target.valueAsNumber : undefined }) }} />
        </label>
        <label className="grid gap-1">Through (UTC)
          <Input type="date" value={date(query.through)} min={date(query.from) || "1970-01-01"} max="9999-12-31"
            onChange={({ target }) => { if (target.validity.valid) filter({ through: target.value ? Date.parse(`${target.value}T23:59:59.999Z`) : undefined }) }} />
        </label>
        <Button variant="ghost" onClick={reset}>Reset</Button>
      </div>
      {scope ? <Button variant="outline" className="max-w-full self-start" onClick={() => { setScope(undefined); filter({ org: undefined, project: undefined }) }}>
        <span className="truncate">{scope}</span> ×
      </Button> : null}
      {result.kind === "waiting" ? <Skeleton className="h-24" /> : result.kind === "failed" ? (
        <EmptyState title="Could not load logs"><Button onClick={() => setRevision(revision + 1)}>Try again</Button></EmptyState>
      ) : (
        <>
          {!result.value.items.length ? <EmptyState title="No matching events" /> : null}
          <ol className="divide-y divide-border text-sm">
            {result.value.items.map(({ at, position, org, name, project, projectName, summary, category }) => (
              <li key={position} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                <time dateTime={new Date(at).toISOString()} className="text-xs text-muted-foreground tabular-nums">{new Date(at).toUTCString()}</time>
                <span className="capitalize text-muted-foreground">{category}</span>
                <span className="min-w-0 grow wrap-anywhere">{summary}</span>
                {org && name ? <button className="truncate underline" onClick={() => { setScope(name); filter({ org, project: undefined }) }}>{name}</button> : null}
                {project && projectName ? <button className="truncate underline" onClick={() => { setScope(projectName); filter({ org, project }) }}>{projectName}</button> : null}
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2">
            {query.before ? <Button variant="outline" onClick={() => filter({})}>Newest events</Button> : null}
            {result.value.before ? <Button variant="outline" onClick={() => setQuery({ ...query, before: result.value.before })}>Older events</Button> : null}
          </div>
        </>
      )}
    </section>
  )
}

function Discounts({ self }: { readonly self: Self }) {
  const [after, setAfter] = useState<string>()
  const [revision, setRevision] = useState(0)
  const [pending, setPending] = useState(false)
  const [confirm, setConfirm] = useState<string>()
  const [error, setError] = useState<string>()
  const [code, setCode] = useState("")
  const [percent, setPercent] = useState("")
  const [months, setMonths] = useState("")
  const person = self.viewer.id
  const result = useLive(self.runtime, `staff/discounts/${person}/${after}/${revision}`, () =>
    Stream.fromEffect(staffInvites(person, { kind: "list", after }, ids.make("IdemKey"))))
  const change = async (request: Exclude<InviteRequest, { kind: "list" }>) => {
    if (pending || !Schema.is(InviteAction)(request)) return
    setError(undefined)
    setPending(true)
    const reply = await attempt(self.runtime, staffInvites(person, request, ids.make("IdemKey")))
    setPending(false)
    if (reply.kind !== "ok") {
      setError(reply.error?.reason === "invalid" ? "Check the code and discount. Active codes must be unique." : "Could not confirm the change. Refresh the list before trying again.")
    } else {
      setConfirm(undefined)
      if (request.kind === "issue") {
        setAfter(undefined)
        setCode("")
        setPercent("")
        setMonths("")
      }
    }
    setRevision((value) => value + 1)
  }
  if (result.kind === "failed" && result.error?.reason === "denied") return <NotFound viewer={self.viewer} />
  return (
    <section className="flex flex-col gap-5">
      <h2 className="text-xl font-semibold">Subscription discounts</h2>
      <p className="text-sm text-muted-foreground">Invite codes apply at first checkout. A discount with a month limit applies only to monthly plans.</p>
      <form className="grid items-end gap-3 text-sm md:grid-cols-[2fr_1fr_1fr_auto]" onSubmit={(event) => {
        event.preventDefault()
        void change({ kind: "issue", code, percent: Number(percent), months: Number(months) })
      }}>
        <label className="grid gap-2">Invite code
          <Input required pattern="[A-Z0-9]{3,32}" title="3–32 letters or digits" placeholder="STUDIO25" value={code} onChange={(e) => setCode(e.target.value.trim().toUpperCase())} />
        </label>
        <label className="grid gap-2">Percent off
          <Input type="number" required min={1} max={100} step={1} value={percent} onChange={(e) => setPercent(e.target.value)} />
        </label>
        <label className="grid gap-2">Months
          <Input type="number" min={1} step={1} placeholder="Unlimited" value={months} onChange={(e) => setMonths(e.target.value)} />
        </label>
        <Button type="submit" disabled={pending || result.kind !== "value"}>Create code</Button>
      </form>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {result.kind === "failed" ? <EmptyState title="Could not load discounts">
        <Button variant="outline" onClick={() => setRevision((value) => value + 1)}>Try again</Button>
      </EmptyState> : result.kind === "waiting" ? <div role="status" aria-label="Loading discounts"><Skeleton className="h-20" /></div> : (
        <>
          <ul className="divide-y divide-border">
            {result.value.items.map((item) => (
              <li key={item.promotion} className="flex flex-wrap items-center gap-3 py-4 text-sm">
                <code className="min-w-0 flex-1 font-semibold wrap-anywhere">{item.code}</code>
                <span>{item.percent}% off · {item.months === 0 ? "Unlimited" : item.months === 1 ? "1 month" : `${item.months} months`}</span>
                <span className="text-muted-foreground">{item.redemptions} redeemed</span>
                {confirm === item.promotion ? <>
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => setConfirm(undefined)}>Cancel</Button>
                  <Button size="sm" variant="destructive" disabled={pending} onClick={() => void change({ kind: "revoke", promotion: item.promotion })}>Stop new redemptions</Button>
                </> : <Button size="sm" variant="ghost" disabled={pending} onClick={() => setConfirm(item.promotion)}>Revoke</Button>}
              </li>
            ))}
          </ul>
          {!result.value.items.length && !result.value.next && !after ? <EmptyState title="No active codes" /> : null}
          <div className="flex gap-3">
            {after ? <Button variant="ghost" disabled={pending} onClick={() => setAfter(undefined)}>First page</Button> : null}
            {result.value.next ? <Button variant="outline" disabled={pending} onClick={() => setAfter(result.value.next)}>Next</Button> : null}
          </div>
        </>
      )}
    </section>
  )
}

function Organizations({ self }: { readonly self: Self }) {
  const [offset, setOffset] = useState(0)
  const [query, setQuery] = useState("")
  const [review, setReview] = useState<Review>()
  const [customer, setCustomer] = useState(false)
  const open = async (visit: Visit, prior?: SupportSummary) => {
    setReview({ kind: "pending", visit, prior })
    const result = await attempt(self.runtime, openSupportView(self.viewer.id, visit))
    setReview((current) => {
      if (current?.kind !== "pending" || current.visit !== visit) return current
      if (result.kind === "ok") return { kind: "opened", org: visit.org, summary: prior ? {
        ...result.value, activity: [...prior.activity, ...result.value.activity],
      } : result.value }
      if (result.error?.reason === "denied") return { kind: "denied" }
      if (result.error?.reason === "changed") return { kind: "changed" }
      return { kind: "failed", visit, prior }
    })
  }
  if (!review) return <Directory key={`${offset}/${query}`} self={self} offset={offset} page={setOffset}
    query={query} search={(text) => { setOffset(0); setQuery(text) }}
    open={(org) => void open({ org, idem: ids.make("IdemKey") })} />
  if (review.kind === "denied") return <NotFound viewer={self.viewer} />
  return (
    <div className="flex flex-col gap-4">
      <Button className="self-start" variant="outline" size="sm" onClick={() => { setReview(undefined); setCustomer(false) }}>Close support view</Button>
      {review.kind === "pending" ? <div role="status" aria-label="Opening support view"><Skeleton className="h-28" /></div>
        : review.kind === "opened" ? <Summary summary={review.summary} customer={customer} toggle={() => setCustomer(!customer)}
          page={(projectOffset) => void open({ org: review.org, idem: ids.make("IdemKey"), projectOffset })} older={() => void open({
          org: review.org, idem: ids.make("IdemKey"), activity: review.summary.older, projectOffset: review.summary.projectOffset,
        }, review.summary)} />
        : review.kind === "changed" ? <EmptyState title="The support summary changed">Close this view and open the organization again to record a new visit.</EmptyState>
        : <EmptyState title="Could not confirm the support view"><Button onClick={() => void open(review.visit, review.prior)}>Try again</Button></EmptyState>}
    </div>
  )
}

export function StaffScreen({ self }: { readonly self: Self }) {
  const [retry, setRetry] = useState(false)
  const access = useStaffAccess(self, retry)
  if (access.kind !== "value" || !access.value) {
    return (
      <PublicLayout place="staff" viewer={self.viewer}>
        {access.kind === "waiting" ? <div role="status" aria-label="Checking staff access"><Skeleton className="h-20" /></div>
          : access.kind === "failed" && access.error?.reason !== "denied" ? (
            <EmptyState title="Could not check staff access"><Button onClick={() => setRetry(!retry)}>Try again</Button></EmptyState>
          ) : <NotFound viewer={self.viewer} />}
      </PublicLayout>
    )
  }
  const current = sections.find(([id]) => id === self.route.params.section)?.[0] ?? "organizations"
  return (
    <PersonShell {...self}>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        <Tabs value={current} onValueChange={(next) => navigate(`${to.staff()}/${next}`)}>
          <TabsList aria-label="Staff console sections" className="flex-wrap">
            {sections.map(([id, label]) => <TabsTrigger key={id} value={id}>{label}</TabsTrigger>)}
          </TabsList>
          <TabsContent value="organizations" className="pt-4">
            {current === "organizations" ? <Organizations self={self} /> : null}
          </TabsContent>
          <TabsContent value="keys" className="pt-4">
            {current === "keys" ? <Discounts self={self} /> : null}
          </TabsContent>
          <TabsContent value="logs" className="pt-4">
            {current === "logs" ? <Logs self={self} /> : null}
          </TabsContent>
          <TabsContent value="cleanup" className="pt-4">
            {current === "cleanup" ? <Cleanup key={self.viewer.id} self={self} /> : null}
          </TabsContent>
        </Tabs>
      </div>
    </PersonShell>
  )
}
