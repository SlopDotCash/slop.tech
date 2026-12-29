// spec/billing/index.md, "Story: Know what everything costs"; spec/billing/index.md, "Story: Never be surprised by a bill"; spec/billing/index.md, "Story: Try before paying"; spec/billing/index.md, "A top-up is at least $10"; spec/billing/index.md, "A refund pays back only the paid balance, never trial credit or included usage"; spec/identity/index.md, "A person without a passkey adds one when a step asks for it, and the step goes on"; spec/keys/index.md, "Story: Redeem a key"
// spec/billing/index.md, "Each paid builder includes generation and shared infrastructure credit"
// spec/approvals/index.md, "A person's own risky action on the approval list goes ahead only after their passkey, in a session"
import {
  Alert,
  Badge,
  Button,
  Card,
  CardFooter,
  CardTitle,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  EmptyState,
  Input,
  Label,
  Progress,
  Select,
  SelectOption,
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
  useToast,
} from "@repo/ui"
import { BusinessReport, cacheGbBytes, canQuoteDomain, capRaiseNeedsApproval, InviteCode, ticksPerHundredth, type InvoiceSummary, type UsageReceipt, liveRegistrationLimitCents, liveRegistrationUsed, minimumTopUp, offerPrice, pointUnits, workspaceTiers, type WalletPurchase, type WorkspaceOffer, planFee, planPrice, PaymentPortalUrl, PlanQuoteSchema, StopRenewalInput } from "@vc/billing"
import { DomainHold } from "./DomainReceipt.tsx"
import { FreeAllowance } from "./FreeAllowance.tsx"
import { hostedGeneration, standardPoints } from "../public/catalog.ts"
import { type AskId, type IdemKey, ids, type InstanceKey, type OrgId, surplusModels } from "@vc/kit"
import { Schema, Stream } from "effect"
import { useState } from "react"
import { committedCents, type MeterFrame, quoteExpiredAt, reportingMonth, spendingReport, type Watch } from "../../frames.vibe"
import { refreshLive, useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { points, purchasedCredits, usd } from "../../money.ts"
import { replyFailureMessage } from "../../projects.ts"
import { href, requestedOffer } from "../../routes.ts"
import { attempt } from "../../run.ts"
import { hasPasskey, registerPasskey, verifyStepUp } from "../../session.vibe"
import { browserRedirect } from "../../shell/browser.ts"
import { may, walletActive } from "../../shell/may.ts"
import { meterOf, refreshFrame, useFrame, valueOf } from "../../shell/watches.ts"
import { workspaceName, type Where } from "../../shell/where.ts"
import { launchTool } from "../../transport.vibe"

interface PaymentRequest<Action> {
  readonly action: Action
  readonly idem: IdemKey
}

type PaymentAttempt<Action> =
  | { readonly kind: "draft" }
  | { readonly kind: "retry"; readonly request: PaymentRequest<Action> }
  | { readonly kind: "enroll" | "passkey"; readonly request: PaymentRequest<Action>; readonly ask: AskId }

const checkoutUrlOf = Schema.decodeUnknownOption(Schema.Struct({ checkoutUrl: Schema.String }))

const checkoutHost = "https://checkout.stripe.com"
const dollarAmount = /^([0-9]+)(?:[.,]([0-9]{0,2}))?$/

const amountCents = (value: string) => {
  const parts = dollarAmount.exec(value.trim())
  return parts === null ? NaN : Number(parts[1]) * 100 + Number((parts[2] ?? "").padEnd(2, "0"))
}

const stripePaymentUrl = (href: string | undefined, origin: typeof checkoutHost | "https://invoice.stripe.com") => {
  if (!href || !URL.canParse(href)) return undefined
  const url = new URL(href)
  return url.protocol === "https:" && url.origin === origin && !url.username && !url.password ? url.href : undefined
}

const stripeCheckoutUrl = (value: unknown) => {
  const decoded = checkoutUrlOf(value)
  return decoded._tag === "Some" ? stripePaymentUrl(decoded.value.checkoutUrl, checkoutHost) : undefined
}

const approvalAsk = (href: string) => {
  const prefix = "/approve/"
  if (!href.startsWith(prefix) || !URL.canParse(href, checkoutHost)) return undefined
  const url = new URL(href, checkoutHost)
  return url.pathname.startsWith(prefix) ? ids.parse("AskId", url.pathname.slice(prefix.length)) : undefined
}

const capAlertOf = (spent: number, cap: number): { readonly variant: "danger" | "warning" | "info" | "neutral"; readonly label: string } => {
  if (cap <= 0) return { variant: "danger", label: "Paid work paused" }
  const ratio = spent / cap
  if (ratio >= 1) return { variant: "danger", label: "100% cap reached" }
  if (ratio >= 0.8) return { variant: "warning", label: "80% alert" }
  if (ratio >= 0.5) return { variant: "info", label: "50% alert" }
  return { variant: "neutral", label: `${Math.round(ratio * 100)}% used` }
}

const capOf = Schema.decodeUnknownOption(Schema.Struct({ cap: Schema.Int, projectCap: Schema.optional(Schema.Int) }))
type Cap = Pick<MeterFrame, "capCents" | "spentCents" | "domainHoldCents">
type ProjectCap = Cap & { readonly id: string; readonly name: string }
type CapAction =
  | { readonly tool: "billing_changeCap"; readonly cap: number }
  | { readonly tool: "billing_changeProjectCap"; readonly project?: string; readonly cap: number }
  | { readonly tool: "billing_approveCapRaise"; readonly previousCap: number; readonly cap: number }
  | { readonly tool: "billing_approveProjectCapRaise"; readonly project?: string; readonly previousCap: number; readonly cap: number }

function ChangeCap({ where, meter, ceiling }: { readonly where: Where; readonly meter: Cap | ProjectCap; readonly ceiling?: number | undefined }) {
  const project = "id" in meter ? meter : undefined
  const shared = project?.id === ""
  const scope = project?.id ? { project: project.id } : {}
  const { capCents } = meter
  const { toast } = useToast()
  const [draft, setDraft] = useState("")
  const [error, setError] = useState<string>()
  const [open, setOpen] = useState(false)
  const entered = amountCents(draft)
  const cap = entered === Math.round(capCents / pointUnits * 100) ? capCents : Math.floor(entered * pointUnits / 100)
  const committed = committedCents(meter)
  const invalid = !Number.isSafeInteger(cap) || cap <= 0 ? "Enter a positive amount with up to two decimal places."
    : meter.domainHoldCents && cap < committed ? "The cap must cover current usage and the pending domain order."
    : ceiling !== undefined && cap > ceiling ? `Enter at most ${points(ceiling)} while usage is shared.`
    : undefined
  const pauses = cap !== capCents && cap <= committed
  const needsApproval = Number.isSafeInteger(cap) && capRaiseNeedsApproval(capCents, cap)
  const showImpact = !invalid && (pauses || needsApproval)
  const action: CapAction = needsApproval
    ? project ? { tool: "billing_approveProjectCapRaise", ...scope, previousCap: capCents, cap } : { tool: "billing_approveCapRaise", previousCap: capCents, cap }
    : project ? { tool: "billing_changeProjectCap", ...scope, cap } : { tool: "billing_changeCap", cap }
  const { busy, payment, reset, submit } = usePaymentApproval(where, action, (value, approved) => {
    const saved = capOf(value)
    if (saved._tag !== "Some" || (project ? saved.value.projectCap : saved.value.cap) !== approved.cap) return false
    setOpen(false)
    toast({ title: `${project?.name ?? "Organization"} cap set to ${points(approved.cap)}`, variant: "success" })
    return true
  })
  const approving = payment.kind === "passkey" || payment.kind === "enroll"

  const saveCap = (form: HTMLFormElement) => {
    if (busy) return
    if (invalid) {
      setError(invalid)
      return
    }
    if (cap === capCents) {
      setOpen(false)
      return
    }
    setError(undefined)
    void submit(form)
  }

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (busy) return
      setError(undefined)
      reset()
      if (next) setDraft((capCents / pointUnits).toFixed(2))
      setOpen(next)
    }}>
      <DialogTrigger asChild>
        {shared ? <Button size="sm" variant="outline">Edit shared limit</Button> : project ? (
          <Button size="sm" variant="outline" data-story='spec/billing/index.md, "Story: Never be surprised by a bill"' data-quint="changeProjectCap" aria-label={`Edit ${project.name} cap`}>Edit cap</Button>
        ) : <Button size="sm" variant="outline">Cap {points(capCents)}</Button>}
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{project?.name ?? workspaceName(where)} spend cap</DialogTitle>
        {shared ? <p className="text-sm text-muted-foreground">This sets the default for projects without their own limit. Lower project caps still apply.</p>
          : project ? <p className="text-sm text-muted-foreground">Only this project’s builds and previews pause at this cap. The organization cap still applies.</p> : null}
        <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); saveCap(event.currentTarget) }}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cap-amount">Monthly cap (points)</Label>
            <Input
              id="cap-amount"
              inputMode="decimal"
              required
              value={approving ? (payment.request.action.cap / pointUnits).toFixed(2) : draft}
              disabled={busy}
              readOnly={approving}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "cap-error" : showImpact ? "cap-impact" : undefined}
              onChange={(event) => { if (!approving && !busy) { setError(undefined); setDraft(event.target.value) } }}
            />
            {error ? <p id="cap-error" role="alert" className="text-sm text-destructive">{error}</p> : showImpact ? (
              <p id="cap-impact" role="status" className="text-sm">
                {needsApproval ? `Raising the cap from ${points(capCents)} to ${points(cap)} requires a passkey. ` : null}
                {pauses ? `You’ve already reached ${points(cap)}. New builds and previews will pause.` : null}
              </p>
            ) : null}
          </div>
          <CardFooter>
            <DialogClose asChild><Button variant="ghost" disabled={busy}>Cancel</Button></DialogClose>
            <Button type="submit" disabled={busy} loading={busy}>
              {payment.kind === "enroll" ? "Add a passkey to approve this" : payment.kind === "passkey" ? "Approve with passkey" : needsApproval ? "Continue to approval" : "Save cap"}
            </Button>
          </CardFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const Deal = Schema.Struct({ held: Schema.Boolean })
const dealOf = (org: OrgId): Watch<Schema.Schema.Type<typeof Deal>> => ({
  schema: Deal,
  cell: { kind: "org", org },
  area: "keys",
  key: "" as InstanceKey,
})

function DealKeyNotice({ where }: { readonly where: Where }) {
  const deal = valueOf(useFrame(where.runtime, dealOf(where.org), "missing"))
  return deal?.held ? (
    <Alert variant="warn">
      This workspace has a deal key on record. No discount has been verified. Check the list price and contact support before paying.
    </Alert>
  ) : null
}

function UsageCard({ meter }: { readonly meter: MeterFrame }) {
  const lines = meter.lines ?? []
  const providerTotal = lines.reduce((sum, row) => sum + row.providerCents, 0)
  const markupTotal = lines.reduce((sum, row) => sum + row.markupCents, 0)

  return (
    <Card className="gap-4 p-0">
      <CardTitle className="px-4 pt-4">{meter.month} spending against the cap</CardTitle>
      <p className="px-4 text-sm text-muted-foreground">Points pay for Surplus generation and Slop runners, Boat compute and hosting across all operating systems. GitHub Actions costs 0 points to Slop. GitHub may bill separately. {hostedGeneration} Metered Surplus generation uses 2.5× actual provider cost, which varies by model and request. Fractional charges carry forward.</p>
      {lines.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-muted-foreground">{meter.spentCents === 0 ? "No spending recorded this month." : "Itemized spending is unavailable for this month."}</p>
      ) : (
        <Table aria-label="Monthly cap spending">
          <TableHeader>
            <TableRow>
              <TableHead>Line</TableHead>
              <TableHead className="text-right">Base points</TableHead>
              <TableHead className="text-right">{meter.cost?.machineAdjustmentCents ? "Adjustment" : "Markup"}</TableHead>
              <TableHead className="text-right">Cap used</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((row) => (
              <TableRow key={row.line}>
                <TableCell>{row.line}</TableCell>
                <TableCell className="text-right tabular-nums">{points(row.providerCents)}</TableCell>
                <TableCell className="text-right tabular-nums">{points(row.markupCents)}</TableCell>
                <TableCell className="text-right tabular-nums">{points(row.providerCents + row.markupCents)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell>Subtotal</TableCell>
              <TableCell className="text-right tabular-nums">{points(providerTotal)}</TableCell>
              <TableCell className="text-right tabular-nums">{points(markupTotal)}</TableCell>
              <TableCell className="text-right tabular-nums">{points(providerTotal + markupTotal)}</TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      )}
    </Card>
  )
}

const receiptDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })
const receiptAmount = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 8 })

function resourceUsed(item: UsageReceipt) {
  if (item.meter === "cache") {
    const gbHours = item.byteHours / cacheGbBytes
    const quantity = gbHours < 0.001 ? "<0.001" : gbHours.toLocaleString("en-US", { maximumFractionDigits: 3 })
    return {
      name: "Cache storage",
      detail: `${quantity} GB-hours · ${item.readings} hourly ${item.readings === 1 ? "reading" : "readings"}`,
    }
  }
  if (item.meter === "surplus") {
    const tier = item.model === surplusModels.Normal.model ? "Normal" : "High"
    return {
      name: `${tier} · ${surplusModels[tier].name}`,
      detail: `${item.inputTokens.toLocaleString()} input · ${item.outputTokens.toLocaleString()} output tokens`,
    }
  }
  const platform = item.platform === "Ios" ? "iOS" : item.platform === "MacOs" ? "macOS" : item.platform
  return {
    name: item.meter === "boat" ? "Boat container" : `${platform} · Slop runner`,
    detail: `${item.seconds.toLocaleString()} ${item.seconds === 1 ? "second" : "seconds"}`,
  }
}

function RecentUsage({ receipts, projects }: { readonly receipts: ReadonlyArray<UsageReceipt>; readonly projects: Where["projects"] }) {
  const [expanded, setExpanded] = useState(false)
  const names = new Map(projects?.map(({ id, name }) => [id, name]))
  const rows = expanded ? receipts : receipts.slice(0, 8)
  return (
    <Card className="gap-3 p-0">
      <CardTitle className="px-4 pt-4">Recent usage receipts</CardTitle>
      <p className="px-4 text-sm text-muted-foreground">
        The latest 100 receipts can span months. Each project carries fractional usage forward until it reaches the smallest billable point unit. A pause or cap can limit the debit.
      </p>
      <Table aria-label="Recent usage receipts">
        <TableHeader>
          <TableRow>
            <TableHead>Project and time</TableHead>
            <TableHead>Usage</TableHead>
            <TableHead className="text-right">Provider cost</TableHead>
            <TableHead className="text-right">Before rounding</TableHead>
            <TableHead className="text-right">Debited</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const resource = resourceUsed(row)
            return (
              <TableRow key={row.id}>
                <TableCell>
                  <div className="max-w-48 truncate" title={row.project}>{names.get(row.project) ?? row.project}</div>
                  <time className="text-xs text-muted-foreground" dateTime={new Date(row.at).toISOString()}>{receiptDate.format(row.at)}</time>
                </TableCell>
                <TableCell>{resource.name}<div className="text-xs text-muted-foreground">{resource.detail}</div></TableCell>
                <TableCell className="text-right tabular-nums">{usd(row.providerTicks / ticksPerHundredth, 6)}</TableCell>
                <TableCell className="text-right tabular-nums">{receiptAmount.format(row.creditTicks / ticksPerHundredth / pointUnits)} points</TableCell>
                <TableCell className="text-right tabular-nums">
                  {points(row.charged)}
                  {row.includedPrompt ? <div className="text-xs text-muted-foreground">Free prompt</div> : null}
                  {row.includedSeconds ? <div className="text-xs text-muted-foreground">{row.includedSeconds.toLocaleString()}s free</div> : null}
                  {row.charged < row.quoted ? <div className="text-xs text-muted-foreground">{points(row.quoted - row.charged)} covered by Slop</div> : null}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
      {receipts.length > 8 ? <CardFooter>
        <Button size="sm" variant="outline" onClick={() => setExpanded(!expanded)}>{expanded ? "Show fewer" : `Show all ${receipts.length} receipts`}</Button>
      </CardFooter> : null}
    </Card>
  )
}

const serviceDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" })
const invoiceStatus = {
  paid: "Paid", partial: "Partially refunded", refunded: "Refunded",
  disputed: "Credit on hold", restored: "Dispute won", reversed: "Dispute lost",
} satisfies Record<InvoiceSummary["status"], string>

function InvoiceTable({ label, invoices }: { readonly label: string; readonly invoices: ReadonlyArray<InvoiceSummary> }) {
  return (
    <Table aria-label={label}>
      <TableHeader>
        <TableRow>
          <TableHead>Service period (UTC)</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-right">Paid</TableHead>
          <TableHead className="text-right">Refunded</TableHead>
          <TableHead className="text-right">Net grant</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {invoices.map((invoice) => (
          <TableRow key={invoice.id}>
            <TableCell>
              {serviceDate.formatRange(invoice.periodStart, invoice.periodEnd)}
              <div className="text-xs text-muted-foreground">{invoice.id}</div>
            </TableCell>
            <TableCell>{invoiceStatus[invoice.status]}</TableCell>
            <TableCell className="text-right tabular-nums">{usd(invoice.totalCents)}</TableCell>
            <TableCell className="text-right tabular-nums">{usd(invoice.refundedCents)}</TableCell>
            <TableCell className="text-right tabular-nums">{points(invoice.creditHundredths)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

const services = {
  surplus: "Model usage", boat: "Boat containers", runner: "Slop runners",
  machine: "Machine time", device: "Device sessions", cache: "Cache storage",
} satisfies Record<BusinessReport["usage"][number]["meter"], string>

function csv(rows: ReadonlyArray<ReadonlyArray<string | number>>) {
  const cell = (value: string | number) => {
    if (typeof value === "number") return String(value)
    const safe = /^[A-Za-z0-9]/.test(value) ? value : "'" + value
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  const text = rows.map((row) => row.map(cell).join(",")).join("\r\n")
  return "data:text/csv;charset=utf-8," + encodeURIComponent(text.toWellFormed())
}

function ReportDetails({ report }: { readonly report: BusinessReport }) {
  const { month, asOf, usage, invoices } = report
  const snapshot = new Date(asOf).toISOString()
  const usageCsv = csv([
    ["Month UTC", "As of UTC", "Project ID", "Service", "Receipts", "Points used"],
    ...usage.map((row) => [month, snapshot, row.project, services[row.meter], row.receipts, row.charged / pointUnits]),
  ])
  const invoicesCsv = csv([
    ["As of UTC", "Invoice ID", "Service start UTC", "Service end UTC", "Status", "Paid USD", "Refunded USD", "Net points"],
    ...invoices.map((row) => [snapshot, row.id, new Date(row.periodStart).toISOString(), new Date(row.periodEnd).toISOString(),
      invoiceStatus[row.status], row.totalCents / 100, row.refundedCents / 100, row.creditHundredths / pointUnits]),
  ])
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4">
        <time className="text-xs text-muted-foreground" dateTime={snapshot}>As of {receiptDate.format(asOf)}</time>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild><a href={usageCsv} download={`usage-${month}.csv`}>Download usage CSV</a></Button>
          <Button size="sm" variant="outline" asChild><a href={invoicesCsv} download={`invoices-${month}.csv`}>Download invoices CSV</a></Button>
        </div>
      </div>
      {usage.length ? <Table aria-label="Monthly metered usage">
        <TableHeader>
          <TableRow>
            <TableHead>Project ID</TableHead>
            <TableHead>Service</TableHead>
            <TableHead className="text-right">Receipts</TableHead>
            <TableHead className="text-right">Points used</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {usage.map((row) => (
            <TableRow key={`${row.project}/${row.meter}`}>
              <TableCell className="font-mono text-xs">{row.project}</TableCell>
              <TableCell>{services[row.meter]}</TableCell>
              <TableCell className="text-right tabular-nums">{row.receipts.toLocaleString()}</TableCell>
              <TableCell className="text-right tabular-nums">{points(row.charged)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={2}>Metered usage</TableCell>
            <TableCell className="text-right tabular-nums">{usage.reduce((sum, row) => sum + row.receipts, 0).toLocaleString()}</TableCell>
            <TableCell className="text-right tabular-nums">{points(usage.reduce((sum, row) => sum + row.charged, 0))}</TableCell>
          </TableRow>
        </TableFooter>
      </Table> : <p className="px-4 text-sm">No metered usage this month.</p>}
      {invoices.length ? <InvoiceTable label="Invoices starting this month" invoices={invoices} />
        : <p className="px-4 text-sm">No subscription invoices started this month.</p>}
    </>
  )
}

function TeamSpending({ where, through }: { readonly where: Where; readonly through: number }) {
  const current = useLive(where.runtime, `reports/month/${through}`, () => reportingMonth(through))
  return current.kind === "value" && current.value
    ? <ReportForm key={current.value} where={where} currentMonth={current.value} /> : null
}

function ReportForm({ where, currentMonth }: { readonly where: Where; readonly currentMonth: string }) {
  const [selection, setSelection] = useState<{ readonly month: string; readonly request?: IdemKey }>({ month: currentMonth })
  const { month, request } = selection
  const result = useLive(where.runtime, `reports/request/${request}`, () =>
    request ? spendingReport(where.viewer.id, where.org, month, request) : Stream.never)
  const value = result.kind === "value" ? result.value : result.kind === "failed" ? "failed" : null
  const report = value === "failed" ? null : value
  const loading = !!request && value === null
  const valid = Schema.is(BusinessReport.fields.month)(month) && month <= currentMonth
  return (
    <Card className="gap-3 px-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4">
        <CardTitle>Monthly team spending</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="report-month">Month (UTC)</Label>
          <Input id="report-month" type="month" className="w-auto" max={currentMonth} value={month}
            onChange={(event) => setSelection({ month: event.target.value })} invalid={!valid} />
          <Button size="sm" disabled={!valid || loading} loading={loading} onClick={() => setSelection({ month, request: ids.make("IdemKey") })}>
            {report ? "Refresh report" : "View report"}
          </Button>
        </div>
      </div>
      <p className="px-4 text-sm text-muted-foreground">Model and runtime usage by project, plus subscription invoices for service starting in the selected month. Excludes fixed fees and older machine or device usage without settlement dates.</p>
      {value === "failed" ? <Alert variant="destructive">Could not load the report. Check your billing access and try again.</Alert> : null}
      {report ? <ReportDetails report={report} /> : null}
    </Card>
  )
}

function ProjectCaps({ where, meter, canEdit }: { readonly where: Where; readonly meter: MeterFrame; readonly canEdit: boolean }) {
  const [draft, setDraft] = useState("")
  const budgets = new Map(meter.projectBudgets?.map((row) => [row.project, row]))
  const fallback = budgets.get("")
  const ceiling = fallback && (fallback.spent > 0 || fallback.held > 0) ? fallback.cap : undefined
  const billingOnly = where.orgFrame?.role === "Billing"
  const byId = billingOnly && canEdit && fallback
  const candidate = ids.parse("ProjectId", draft.trim())
  const listed = billingOnly ? [...budgets.keys()].filter(Boolean).map((id) => ({ id, name: id })) : where.projects ?? []
  const caps: ReadonlyArray<ProjectCap> = budgets.size ? listed.flatMap(({ id, name }) => {
    const row = budgets.get(id) ?? fallback
    return row ? [{ id, name, spentCents: row.spent, capCents: row.cap, domainHoldCents: row.held }] : []
  }) : billingOnly ? [] : meter.projectCaps ?? []
  if (!caps.length && ceiling === undefined && !byId) return null
  return (
    <Card className="gap-3">
      <CardTitle>Project spend caps</CardTitle>
      {byId ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cap-project">Set a cap by project ID</Label>
          <div className="flex items-center gap-2">
            <Input id="cap-project" placeholder="prj_…" autoComplete="off" autoCapitalize="none" spellCheck={false}
              value={draft} onChange={(event) => setDraft(event.target.value)} aria-describedby="cap-project-hint" />
            {candidate && !budgets.has(candidate) ? (
              <ChangeCap key={JSON.stringify([candidate, byId.cap, ceiling])} where={where} ceiling={ceiling}
                meter={{ id: candidate, name: candidate, spentCents: byId.spent, capCents: byId.cap, domainHoldCents: byId.held }} />
            ) : null}
          </div>
          <p id="cap-project-hint" role="status" className="text-xs text-muted-foreground">
            {candidate && budgets.has(candidate) ? "This project is listed below."
              : draft.trim() && !candidate ? "Enter the full project ID starting with prj_."
              : "You can set a cap before the first charge."}
          </p>
        </div>
      ) : null}
      {fallback && ceiling !== undefined ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p className="grow basis-64 text-muted-foreground">Earlier usage could not be assigned to a project. It counts once toward the organization total. Projects share a limit of {points(ceiling)} until this usage resets.</p>
          {canEdit ? <ChangeCap key={ceiling} where={where} meter={{ id: "", name: "Shared project", spentCents: fallback.spent, capCents: ceiling, domainHoldCents: fallback.held }} /> : null}
        </div>
      ) : null}
      {caps.map((project) => {
        const committed = committedCents(project)
        return (
          <div key={project.id} className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="grow truncate font-medium">{project.name}</span>
              {committed >= project.capCents ? <Badge variant="danger">Cap reached</Badge> : null}
              <span className="text-xs text-muted-foreground tabular-nums">{points(committed)} / {points(project.capCents)}</span>
              {canEdit && budgets.size > 0 && ids.parse("ProjectId", project.id) ? <ChangeCap key={JSON.stringify([project.capCents, ceiling])} where={where} meter={project} ceiling={ceiling} /> : null}
            </div>
            <Progress value={committed} max={Math.max(1, project.capCents)} aria-label={`${project.name} spend cap`} />
            {project.domainHoldCents ? <span className="text-xs text-muted-foreground">Includes {points(project.domainHoldCents)} reserved for a domain.</span> : null}
          </div>
        )
      })}
    </Card>
  )
}

const refundOf = Schema.decodeUnknownOption(Schema.Struct({ kind: Schema.Literal("refundRequested"), amount: Schema.Number }))

type PlanQuote = typeof PlanQuoteSchema.Type
type Renewal = Pick<StopRenewalInput, "revision" | "periodEnd" | "renewing">
type PaymentAction =
  | CapAction
  | { readonly tool: "billing_managePlan" }
  | { readonly tool: "billing_refund"; readonly amount: number }
  | ({ readonly tool: "billing_topUp" } & WalletPurchase)
  | ({ readonly tool: "billing_approvePlan"; readonly revision: number } & PlanQuote)
  | ({ readonly tool: "billing_stopRenewal" } & Renewal)

function usePaymentApproval<Action extends PaymentAction>(where: Where, action: Action, confirm: (value: unknown, approved: Action, sequence: number) => boolean) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [payment, setPayment] = useState<PaymentAttempt<Action>>({ kind: "draft" })
  const reset = () => setPayment({ kind: "draft" })
  const send = async (element: HTMLElement, request: PaymentRequest<Action>, ask?: AskId) => {
    const { tool, ...fields } = request.action
    const outcome = await attempt(where.runtime, launchTool(where.viewer.id, tool, { org: where.org, ...fields },
      request.idem, ask === undefined ? { kind: "inline" } : { kind: "approved", ask }))
    if (!element.isConnected) return
    const reply = outcome.kind === "ok" ? outcome.value : undefined
    if (reply?.kind === "refused" && reply.why.kind === "NotAnInput") {
      reset()
      const title = reply.why.issues === "Wallet Checkout approval expired" ? "Checkout approval expired. Approve this top-up again." : reply.why.issues
      toast({ title, variant: "warning" })
      return
    }
    if (reply?.kind === "refused" && reply.why.kind === "NeedsBrowser") {
      const approval = approvalAsk(reply.why.url)
      if (approval !== undefined) {
        const held = await attempt(where.runtime, hasPasskey(where.viewer.id))
        if (held.kind === "failed") {
          setPayment({ kind: "retry", request })
          toast({ title: held.error?.reason ?? "Could not check your passkeys.", variant: "danger" })
          return
        }
        setPayment({ kind: held.value ? "passkey" : "enroll", request, ask: approval })
        return
      }
    }
    if (reply?.kind === "done" && confirm(reply.value, request.action, reply.seq)) {
      reset()
      return
    }
    setPayment({ kind: "retry", request })
    const fallback = action.tool === "billing_refund" ? "Could not request a refund. Try again."
      : action.tool === "billing_topUp" ? "Could not open Stripe Checkout. Try again."
      : action.tool === "billing_managePlan" ? "Could not open payment settings. Try again."
      : action.tool === "billing_stopRenewal" ? "Could not confirm the renewal change. Check your plan."
      : action.tool === "billing_changeCap" || action.tool === "billing_approveCapRaise" ? "Could not confirm the new organization cap."
      : action.tool === "billing_changeProjectCap" || action.tool === "billing_approveProjectCapRaise" ? "Could not confirm the new project cap."
      : "Could not confirm plan approval. Check the latest quote."
    toast({ title: replyFailureMessage(outcome, fallback) ?? fallback, variant: "danger" })
  }

  const submit = async (element: HTMLElement) => {
    if (busy) return
    setBusy(true)
    try {
      if (payment.kind === "enroll") {
        const outcome = await attempt(where.runtime, registerPasskey(where.viewer.id))
        if (outcome.kind === "ok") setPayment({ ...payment, kind: "passkey" })
        else toast({ title: outcome.error?.reason ?? "Could not add the passkey.", variant: "danger" })
        return
      }
      if (payment.kind === "passkey") {
        const outcome = await attempt(where.runtime, verifyStepUp({ ask: payment.ask, person: where.viewer.id }))
        if (outcome.kind === "failed") {
          toast({ title: outcome.error?.reason ?? "Passkey verification failed.", variant: "danger" })
          return
        }
      }
      if (!element.isConnected || (action.tool === "billing_approvePlan" && Date.now() >= action.expiresAt) ||
          (action.tool === "billing_stopRenewal" && Date.now() >= action.periodEnd)) return
      const request = payment.kind === "passkey" || (payment.kind === "retry" && JSON.stringify(payment.request.action) === JSON.stringify(action))
        ? payment.request : { action, idem: ids.make("IdemKey") }
      await send(element, request, payment.kind === "passkey" ? payment.ask : undefined)
    } finally {
      setBusy(false)
    }
  }
  return { busy, payment, reset, submit }
}

type WalletAction =
  | { readonly refundCents: number }
  | { readonly offer: WorkspaceOffer }
  | { readonly domain: "live" | "sandbox" }

function WalletPayment({ where, ...purchase }: { readonly where: Where } & WalletAction) {
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const offer = "offer" in purchase ? purchase.offer : undefined
  const refundCents = "refundCents" in purchase ? purchase.refundCents : undefined
  const domain = "domain" in purchase ? purchase.domain : undefined
  const maximum = domain === "live" ? liveRegistrationLimitCents : 99_999_999
  const packPrice = offer?.plan === "Business" ? 3000 : 1500
  const [topUpDollars, setTopUpDollars] = useState(String((offer ? packPrice : minimumTopUp) / 100))
  const isRefund = refundCents !== undefined
  const cents = refundCents ?? amountCents(topUpDollars)
  const validAmount = Number.isSafeInteger(cents) && (isRefund || (cents >= minimumTopUp && cents <= maximum && (!offer || cents % packPrice === 0)))
  const action: PaymentAction = isRefund ? { tool: "billing_refund", amount: cents }
    : offer ? { tool: "billing_topUp", amount: cents, plan: offer.plan, points: cents / packPrice * 50 }
    : { tool: "billing_topUp", amount: cents, purpose: "domain" }
  const { busy, payment, reset, submit } = usePaymentApproval(where, action, (value, approved) => {
    const { amount } = approved
    if (isRefund) {
      const received = refundOf(value)
      if (received._tag !== "Some" || received.value.amount !== amount) return false
      setOpen(false)
      toast({ title: "Refund requested", variant: "info" })
    } else {
      const url = stripeCheckoutUrl(value)
      if (!url) return false
      browserRedirect(url)
    }
    return true
  })
  const approving = payment.kind === "passkey" || payment.kind === "enroll"
  const charge = approving ? payment.request.action.amount : cents

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (busy) return
      setOpen(next)
      if (!next) reset()
    }}>
      <DialogTrigger asChild><Button size="sm" variant={isRefund ? "ghost" : "primary"}>{isRefund ? "Request refund" : offer ? "Buy points" : "Add domain funds"}</Button></DialogTrigger>
      <DialogContent>
        <DialogTitle>{isRefund ? "Refund wallet balance" : offer ? "Buy workspace points" : "Add domain funds"}</DialogTitle>
        <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); if (validAmount) void submit(event.currentTarget) }}>
          {isRefund ? (
            <p className="text-sm text-muted-foreground">
              Stripe will return {usd(payment.kind === "draft" ? refundCents : payment.request.action.amount)} to the original payment methods. This removes any legacy wallet points funded by those payments.
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="topup-amount">{offer ? "Points to add" : "Amount (USD)"}</Label>
              {offer ? <Select id="topup-amount" disabled={busy || approving} value={String(cents)} onChange={(event) => setTopUpDollars(String(Number(event.target.value) / 100))}>
                {[1, 2, 5, 10, 20].map((packs) => <SelectOption key={packs} value={String(packs * packPrice)}>{packs * 50} points · {usd(packs * packPrice)}</SelectOption>)}
              </Select> : (
              <Input
                id="topup-amount" inputMode="decimal" required
                value={approving ? (charge / 100).toFixed(2) : topUpDollars}
                aria-invalid={!validAmount} aria-describedby="topup-range"
                readOnly={busy || approving}
                onChange={(event) => setTopUpDollars(event.target.value)}
              />)}
              {validAmount ? <p role="status">{offer ? `${points(charge / packPrice * 50 * pointUnits)} added after Stripe confirms payment.`
                : domain === "sandbox" ? `Stripe will simulate a ${usd(charge)} deposit. No money will be charged.`
                : `Stripe will collect ${usd(charge)} for domain registration.`}</p> : null}
              <p id="topup-range" className="text-sm text-muted-foreground">{offer ? <>One-time charge of {usd(cents)}. {offer.plan} top-ups cost {usd(packPrice)} per 50 points and expire 12 months after purchase. Unexpired subscription and pack points are suspended when the subscription ends and reactivate on paid resubscription.</> : <>Enter {usd(minimumTopUp)} to {usd(maximum)}. {domain === "sandbox" ? "Use these test funds for simulated registrations." : "This pilot covers one domain per organization. Unused dollars are refundable and never expire. You approve the purchase separately."}</>}</p>
            </div>
          )}
          <CardFooter>
            <DialogClose asChild><Button variant="ghost" disabled={busy}>Cancel</Button></DialogClose>
            <Button type="submit" disabled={busy || !validAmount} loading={busy}>
              {payment.kind === "enroll" ? "Add a passkey to approve this" : payment.kind === "passkey" ? "Approve with passkey" : isRefund ? "Continue to approval" : "Continue to Stripe"}
            </Button>
          </CardFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const portalOf = Schema.decodeUnknownOption(Schema.Struct({ url: PaymentPortalUrl }))

function ManagePaymentMethod({ where }: { readonly where: Where }) {
  const { busy, payment, submit } = usePaymentApproval(where, { tool: "billing_managePlan" }, (value) => {
    const portal = portalOf(value)
    if (portal._tag === "None") return false
    browserRedirect(portal.value.url)
    return true
  })
  return <Button size="sm" variant="outline" className="self-start" disabled={busy} loading={busy} onClick={(event) => void submit(event.currentTarget)}>
    {payment.kind === "enroll" ? "Add a passkey to approve this" : payment.kind === "passkey" ? "Open payment settings with passkey" : "Update payment method"}
  </Button>
}

function WorkspaceTopUp({ where, offer, through }: { readonly where: Where; readonly offer: WorkspaceOffer; readonly through: number }) {
  const expiry = useLive(where.runtime, `topup/${through}`, () => quoteExpiredAt(through))
  return expiry.kind === "waiting" ? <WalletPayment where={where} offer={offer} /> : null
}

type Plan = NonNullable<MeterFrame["builderPlan"]>
const quoteReceipt = Schema.decodeUnknownOption(Schema.Struct({ quoteId: PlanQuoteSchema.fields.quoteId }))
const showPlanTerms = (phase: Plan["phase"], reviewing: boolean) =>
  phase === "starting" || phase === "checkout" || phase === "pending" || (phase === "quoted" && reviewing)

type SubmittedPlan = "stopping" | { readonly quoteId: string; readonly approved: boolean; readonly sequence: number }

function usePlanRequest(sequence: number | undefined) {
  const [pending, setPending] = useState<"requesting" | SubmittedPlan | { readonly after: number; readonly action: SubmittedPlan }>()
  const request = typeof pending === "object" && "after" in pending
    ? pending.after > 0 && sequence !== undefined && sequence >= pending.after ? pending.action : "uncertain"
    : pending
  const submitted = (action: SubmittedPlan, matches: boolean, after: number) =>
    setPending(matches ? action : { after, action })
  const onApproved = (quoteId: string) => (matches: boolean, position: number) =>
    submitted({ quoteId, approved: true, sequence: position }, matches, position)
  const stopped = (matches: boolean, position: number) => submitted("stopping", matches, position)
  return { request, setRequest: setPending, onApproved, stopped } as const
}

function useInvoicePayment(where: Where, plan: Plan, declined: boolean, terms: PlanQuote | undefined) {
  const renewal = declined && !plan.quote && !plan.paidThrough && !plan.endingAt
  const url = plan.phase === "pending" && (declined ? renewal : terms) ? stripePaymentUrl(plan.paymentUrl, "https://invoice.stripe.com") : undefined
  const expiresAt = url ? renewal ? plan.paymentExpiresAt : terms?.periodEnd : undefined
  const key = `invoice-expiry/${expiresAt}`
  const expiry = useLive(where.runtime, key, () => expiresAt ? quoteExpiredAt(expiresAt) : Stream.empty)
  if (!url || !expiresAt || expiry.kind !== "waiting") return undefined
  return () => {
    if (Date.now() >= expiresAt) refreshLive(where.runtime, key)
    else browserRedirect(url)
  }
}

function ApprovePlan({ where, revision, quote, onApproved, onSubmitting, refresh }: {
  readonly where: Where
  readonly revision: number
  readonly quote: PlanQuote
  readonly onApproved: (matches: boolean, sequence: number) => void
  readonly onSubmitting: (pending: boolean) => void
  readonly refresh: () => void
}) {
  const expiry = useLive(where.runtime, `plan/${quote.quoteId}/${quote.expiresAt}`, () => quoteExpiredAt(quote.expiresAt))
  const { busy, payment, submit } = usePaymentApproval(where, { tool: "billing_approvePlan", revision, ...quote }, (value, _action, sequence) => {
    const receipt = quoteReceipt(value)
    const matches = receipt._tag === "Some" && receipt.value.quoteId === quote.quoteId
    onApproved(matches, sequence)
    return matches
  })
  const approve = async (button: HTMLButtonElement) => {
    onSubmitting(true)
    try {
      await submit(button)
    } finally {
      onSubmitting(false)
    }
  }
  if (expiry.kind !== "waiting") return (
    <div className="flex flex-wrap items-center gap-3">
      <span role="status">This quote expired.</span>
      <Button variant="outline" disabled={busy} onClick={refresh}>Get a new quote</Button>
    </div>
  )
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-sm">
        {quote.change === "schedule" ? `No charge now. This change starts ${new Date(quote.periodEnd).toLocaleString()}.` : quote.change === "resume" ? "Restore renewal without a charge now." : quote.periodEnd === 0 ? `Complete the ${usd(quote.amount)} subscription payment in Stripe after approval.` : !quote.offer && quote.amount === 0 ? "Approval adds these seats after Stripe confirms the $0.00 invoice." : `Approval charges ${usd(quote.amount)} to the subscription card.`}
        {" "}Quote expires {new Date(quote.expiresAt).toLocaleTimeString()}.
      </p>
      <Button disabled={busy} loading={busy} onClick={(event) => void approve(event.currentTarget)}>
        {payment.kind === "enroll" ? "Add a passkey to approve this" : payment.kind === "passkey"
          ? `Approve ${usd(quote.amount)} with passkey` : "Continue to plan approval"}
      </Button>
    </div>
  )
}

const renewalReceipt = Schema.decodeUnknownOption(Schema.Struct({
  periodEnd: StopRenewalInput.fields.periodEnd, renewing: StopRenewalInput.fields.renewing,
}))

function StopRenewal({ where, renewal, offer, amount, onSubmitted }: {
  readonly amount: number
  readonly where: Where
  readonly renewal: Renewal
  readonly offer?: WorkspaceOffer
  readonly onSubmitted: (confirmed: boolean, sequence: number) => void
}) {
  const [open, setOpen] = useState(false)
  const { periodEnd, renewing } = renewal
  const expiry = useLive(where.runtime, `renewal/${periodEnd}`, () => quoteExpiredAt(periodEnd))
  const { busy, payment, reset, submit } = usePaymentApproval(where, { tool: "billing_stopRenewal", ...renewal }, (value, _action, sequence) => {
    const receipt = renewalReceipt(value)
    const matches = receipt._tag === "Some" && receipt.value.periodEnd === periodEnd && receipt.value.renewing === renewing
    onSubmitted(matches, sequence)
    return matches
  })
  if (expiry.kind !== "waiting") return null
  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (busy) return
      setOpen(next)
      if (!next) reset()
    }}>
      <DialogTrigger asChild><Button size="sm" variant="ghost" className="self-start">Turn off renewal</Button></DialogTrigger>
      <DialogContent>
        <DialogTitle>Turn off renewal for {workspaceName(where)}?</DialogTitle>
        <p className="text-sm">
          {offer ? <>This stops the {usd(amount)} {offer.cadence === "year" ? "annual" : "monthly"} {offer.plan} workspace renewal. Paid access lasts until {new Date(periodEnd).toLocaleString()}. Unexpired subscription and pack points are then suspended until you resubscribe to a paid plan before their expiry dates.</> : <>This stops the {usd(amount)} monthly renewal for {renewing} {renewing === 1 ? "builder" : "builders"}. Paid access and remaining included points last until {new Date(periodEnd).toLocaleString()}.</>}
        </p>
        <CardFooter className="flex-wrap">
          <DialogClose asChild><Button variant="ghost" disabled={busy}>Keep renewal on</Button></DialogClose>
          <Button variant="destructive" disabled={busy} loading={busy} onClick={(event) => void submit(event.currentTarget)}>
            {payment.kind === "enroll" ? "Add a passkey to approve this" : payment.kind === "passkey"
              ? "Turn off renewal with passkey" : "Continue to confirmation"}
          </Button>
        </CardFooter>
      </DialogContent>
    </Dialog>
  )
}

const offerLabel = (offer: WorkspaceOffer) => `${offer.plan} · ${offer.points.toLocaleString()} points/month`
const sameOffer = (a: WorkspaceOffer | undefined, b: WorkspaceOffer) => a?.plan === b.plan && a.cadence === b.cadence && a.points === b.points

function PromotionInput({ code, setCode }: { readonly code: string; readonly setCode: (code: string) => void }) {
  return <label className="grid gap-1 text-sm">Invite code (optional)
    <Input value={code} maxLength={32} pattern="[A-Z0-9]{3,32}" title="3–32 letters or digits" onChange={(event) => setCode(event.target.value.trim().toUpperCase())} />
  </label>
}

function WorkspacePlanCard({ where, plan, canPay, sequence, declined }: {
  readonly where: Where
  readonly plan: Plan
  readonly canPay: boolean
  readonly sequence: number | undefined
  readonly declined: boolean
}) {
  const { toast } = useToast()
  const { phase, quote, offer, paidThrough } = plan
  const firstTerm = !offer && !paidThrough && !plan.renewing && !plan.frozen
  const [selected, setSelected] = useState<WorkspaceOffer>(() => {
    const selectable = phase === "ready" || phase === "failed" || (firstTerm && phase === "quoted")
    const linked = where.route.place === "billing" && !plan.endingAt && !plan.nextOffer && selectable
      ? requestedOffer(where.route.query) : undefined
    return linked ?? quote?.offer ?? plan.nextOffer ?? offer ?? { plan: "Pro", cadence: "month", points: standardPoints.Pro }
  })
  const { request, setRequest, onApproved, stopped } = usePlanRequest(sequence)
  const [submitting, setSubmitting] = useState(false)
  const [code, setCode] = useState("")
  const [editing, setEditing] = useState(false)
  const invalidCode = firstTerm && !!code && !Schema.is(InviteCode)(code)
  const replaced = typeof request === "object" && sequence !== undefined && sequence > request.sequence &&
    (phase === "ready" || phase === "ending" || (quote !== undefined && quote.quoteId !== request.quoteId))
  const waiting = request === "requesting" || request === "uncertain" ||
    (request === "stopping" && phase !== "ending" && phase !== "failed" && phase !== "review") ||
    (typeof request === "object" && !replaced && phase !== "failed" && phase !== "review" &&
      (request.quoteId !== quote?.quoteId || (request.approved && phase === "quoted")))
  const scheduled = !!plan.nextOffer || !!plan.endingAt
  const reviewing = !editing && (scheduled || sameOffer(quote?.offer, selected))
  const terms = !waiting && quote?.offer && showPlanTerms(phase, reviewing) ? quote : undefined
  const editable = phase === "ready" || phase === "failed" || phase === "quoted"
  const mutable = !waiting && !submitting && (editable || phase === "ending")
  const choosing = canPay && editable && !scheduled
  const review = choosing && !terms && (phase !== "ready" || declined || !sameOffer(offer, selected))
  const renewalOffer = plan.nextOffer ?? offer
  const details = !canPay ? offer : terms?.offer ?? (choosing ? selected : renewalOffer)
  const checkout = phase === "checkout" && terms ? stripeCheckoutUrl(plan) : undefined
  const payment = useInvoicePayment(where, plan, declined, terms)
  const getQuote = async (choice = selected) => {
    if (!canPay || waiting || submitting || invalidCode) return
    if (where.route.place === "billing" && requestedOffer(where.route.query)) {
      const query = new URLSearchParams(where.route.query)
      for (const field of ["plan", "points", "cadence"]) query.delete(field)
      navigate(href("/:org/billing", where.route.params, query), { replace: true })
    }
    setSelected(choice)
    setRequest("requesting")
    const outcome = await attempt(where.runtime, launchTool(where.viewer.id, "billing_quotePlan", { org: where.org, revision: plan.revision, offer: choice, ...(firstTerm && code ? { code } : {}) }))
    const reply = outcome.kind === "ok" && outcome.value.kind === "done" ? outcome.value : undefined
    const receipt = reply && quoteReceipt(reply.value)
    if (reply && receipt?._tag === "Some") {
      setEditing(false)
      setRequest({ quoteId: receipt.value.quoteId, approved: false, sequence: reply.seq })
      return
    }
    setRequest(undefined)
    const fallback = "Could not confirm the workspace quote. Try again."
    toast({ title: replyFailureMessage(outcome, fallback) ?? fallback, variant: "danger" })
  }
  const status = request === "uncertain" ? "Could not confirm the plan change. Refresh billing to check the latest plan."
    : waiting ? "Waiting for the latest plan details…"
    : phase === "quoting" ? "Getting the price from Stripe…"
    : phase === "starting" ? "Waiting for Stripe to confirm the plan change."
    : phase === "pending" && declined ? payment ? "Generation and paid points resume when Stripe confirms payment." : "The renewal invoice is unavailable. Refresh billing or contact support."
    : phase === "pending" ? payment ? "Complete payment on Stripe to resume paid access." : "Waiting for Stripe to confirm payment. Paid access hasn’t changed."
    : phase === "updating" ? "Updating the subscription with Stripe…"
    : phase === "review" ? "This subscription needs a support review. Contact support before paying again."
    : phase === "failed" && firstTerm && code ? "Check the invite code. Limited-duration discounts require a monthly plan. The discounted price must be $0 or at least $0.50."
    : phase === "failed" ? "The plan change failed. Review a fresh quote to try again."
    : phase === "ending" && plan.endingAt ? `Renewal is off. Paid access lasts until ${new Date(plan.endingAt).toLocaleString()}.`
    : phase === "checkout" && !checkout ? "Stripe Checkout is unavailable. Refresh billing to check the subscription."
    : undefined

  return (
    <Card className="gap-4" aria-label="Workspace subscription">
      <CardTitle>{offer ? `${offer.plan} workspace subscription` : "Workspace subscriptions"}</CardTitle>
      <p className="text-sm">All builders in this workspace are included at no added cost. Points are shared across the workspace.</p>
      {offer ? <dl className="grid grid-cols-[1fr_auto] gap-2 text-sm tabular-nums">
        <dt>Current subscription</dt><dd>{offerLabel(offer)}</dd>
        <dt>{phase === "ending" ? "Renewal stopped" : "Subscription price"}</dt><dd>{usd(plan.nextOffer ? offerPrice(offer) : plan.renewalAmount ?? offerPrice(offer))}/{offer.cadence === "year" ? "year" : "month"}</dd>
        {paidThrough ? <><dt>Paid through</dt><dd>{serviceDate.format(paidThrough)}</dd></> : null}
        {plan.discount ? <><dt>Plan discount</dt><dd>{plan.discount.percent}% off {plan.discount.months ? "for " + plan.discount.months + (plan.discount.months === 1 ? " month" : " months") : "each term"}</dd></> : null}
        {plan.releasesAt ? <><dt>Next monthly points deposit</dt><dd>{serviceDate.format(plan.releasesAt)}</dd></> : null}
      </dl> : null}
      {plan.nextOffer ? <Alert>Scheduled: {offerLabel(plan.nextOffer)} at {usd(plan.renewalAmount ?? offerPrice(plan.nextOffer))}/{plan.nextOffer.cadence === "year" ? "year" : "month"}{paidThrough ? ` from ${serviceDate.format(paidThrough)}` : " at renewal"}. Your current plan remains in effect until then.</Alert> : null}
      {plan.adjustment ? <Alert variant="warn">{plan.adjustment === "dispute" ? "A payment is disputed. Its points and paid access may be on hold." : plan.adjustment === "review" ? "A subscription adjustment needs support review." : "A payment was reversed. Any unused points from that payment were removed."}</Alert> : null}
      <dl aria-label="Points breakdown" className="grid grid-cols-[1fr_auto] gap-2 text-sm tabular-nums">
        {plan.current !== undefined ? <><dt>Current points</dt><dd>{points(plan.current)}</dd></> : null}
        {plan.rollover !== undefined ? <><dt>Rollover points</dt><dd>{points(plan.rollover)}</dd></> : null}
        {plan.frozen !== undefined ? <><dt>Suspended paid points</dt><dd>{points(plan.frozen)}</dd></> : null}
        {plan.expiresAt ? <><dt>Next points expiry</dt><dd>{serviceDate.format(plan.expiresAt)}</dd></> : null}
      </dl>
      {canPay && offer && (paidThrough || plan.endingAt) ? <WorkspaceTopUp key={JSON.stringify([offer, paidThrough, plan.endingAt])}
        where={where} offer={offer} through={paidThrough ?? plan.endingAt ?? 0} /> : null}
      {plan.frozen ? <p role="status" className="text-sm">Resubscribe to a paid plan before expiry to reactivate these suspended points. Their expiry dates do not change.</p> : null}
      {choosing ? <div className="flex flex-wrap gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="workspace-plan">Plan</Label>
          <Select id="workspace-plan" value={selected.plan} disabled={!mutable} onChange={(event) => {
            const value = event.target.value
            if (value !== "Pro" && value !== "Business") return
            const standard = firstTerm && selected.points === standardPoints[selected.plan]
            setSelected({ ...selected, plan: value, points: standard ? standardPoints[value] : selected.points })
          }}><SelectOption value="Pro">Pro</SelectOption><SelectOption value="Business">Business</SelectOption></Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="workspace-points">Monthly points</Label>
          <Select id="workspace-points" value={String(selected.points)} disabled={!mutable} onChange={(event) => {
            const points = Number(event.target.value)
            if (workspaceTiers.includes(points)) setSelected({ ...selected, points })
          }}>{workspaceTiers.map((points) => <SelectOption key={points} value={String(points)}>{points.toLocaleString()} points</SelectOption>)}</Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="workspace-cadence">Billing period</Label>
          <Select id="workspace-cadence" value={selected.cadence} disabled={!mutable} onChange={(event) => {
            const cadence = event.target.value
            if (cadence === "month" || cadence === "year") setSelected({ ...selected, cadence })
          }}><SelectOption value="month">Monthly</SelectOption><SelectOption value="year">Annual · 2 months free</SelectOption></Select>
        </div>
      </div> : null}
      {details ? <p className="text-sm">
        {review ? <><strong>{usd(offerPrice(selected))}/{selected.cadence === "year" ? "year" : "month"}</strong>{" "}for {selected.points.toLocaleString()} points each month.</> : null}
        {details.plan === "Business" ? " Business includes monthly team spending reports and invoice exports." : null}
        {details.cadence === "year" ? " Pay annually and receive points in 12 monthly installments. Points expire one month after the annual term ends." : " Unused monthly points roll over for one cycle and expire after two billing cycles."}
        {" "}Unexpired subscription and pack points are suspended after the subscription ends and reactivate if you resubscribe before expiry. Legacy wallet points remain available.
      </p> : null}
      {terms ? <div aria-label="Workspace quote" className="flex flex-col gap-2 border-t border-border pt-3">
        <strong>{offerLabel(terms.offer ?? selected)}</strong>
        <dl className="grid grid-cols-[1fr_auto] gap-2 text-sm tabular-nums">
          <dt>{terms.change === "schedule" ? "Charge now" : terms.change === "upgrade" ? "Upgrade charge now" : "Due now"}</dt><dd>{usd(terms.amount)}</dd>
          <dt>Points added now</dt><dd>{points(terms.credit)}</dd>
          {terms.discount ? <><dt>Invite discount</dt><dd>{terms.discount.percent}% off {terms.discount.months === 0 ? "each term" : terms.discount.months === 1 ? "the first month" : "the first " + terms.discount.months + " months"}</dd></> : null}
          {terms.discount && terms.discount.months > 0 ? <><dt>After discount ends</dt><dd>{usd(offerPrice(terms.offer ?? selected))}/month</dd></> : null}
          <dt>Recurring price</dt><dd>{usd(terms.renewalAmount ?? offerPrice(terms.offer ?? selected))}/{(terms.offer ?? selected).cadence === "year" ? "year" : "month"}</dd>
          {terms.periodEnd ? <><dt>{terms.change === "schedule" ? "Change takes effect" : "Current term ends"}</dt><dd>{serviceDate.format(terms.periodEnd)}</dd></> : null}
        </dl>
        {terms.change === "upgrade" ? <p className="text-sm">The charge covers this full monthly allocation and any remaining months. Your plan changes after payment, and existing points keep their expiry dates.</p> : null}
        {canPay && phase === "quoted" ? <ApprovePlan key={JSON.stringify(terms)} where={where} revision={plan.revision} quote={terms}
          onSubmitting={setSubmitting} refresh={() => firstTerm && terms.discount && !code ? setEditing(true) : void getQuote(terms.offer)}
          onApproved={onApproved(terms.quoteId)} /> : null}
        {firstTerm && canPay && phase === "quoted" ? <Button variant="ghost" className="self-start" disabled={submitting} onClick={() => setEditing(true)}>{terms.discount ? "Change invite code" : "Add invite code"}</Button> : null}
      </div> : null}
      {status ? <p role="status" className="text-sm">{status}</p> : null}
      {!canPay ? <p className="text-sm">An Owner or Billing member can approve subscription changes.</p> : null}
      {review && mutable && firstTerm ? <>
        <PromotionInput code={code} setCode={setCode} />
        {invalidCode ? <p role="alert" className="text-sm">Enter 3 to 32 letters or digits.</p> : null}
        {selected.cadence === "year" ? <p className="text-sm text-muted-foreground">Only invite codes with no time limit apply to annual plans.</p> : null}
      </> : null}
      {review && mutable ? <Button className="self-start" disabled={invalidCode}
        onClick={() => void getQuote()}>{plan.frozen ? "Review resubscription" : "Review workspace plan"}</Button> : null}
      {canPay && !waiting && checkout ? <Button className="self-start" onClick={() => browserRedirect(checkout)}>Open Stripe Checkout</Button> : null}
      {canPay && !waiting && payment ? <Button className="self-start" onClick={payment}>{declined ? "Pay renewal on Stripe" : "Complete payment on Stripe"}</Button> : null}
      {canPay && mutable && offer && scheduled && phase !== "quoted" ? <Button className="self-start" variant="outline" onClick={() => void getQuote(offer)}>{plan.nextOffer ? "Keep current plan" : "Restore renewal"}</Button> : null}
      {canPay && mutable && renewalOffer && paidThrough && plan.renewing > 0 && phase !== "ending" ? <StopRenewal where={where} offer={renewalOffer} amount={plan.renewalAmount ?? offerPrice(renewalOffer)}
        renewal={{ revision: plan.revision, periodEnd: paidThrough, renewing: plan.renewing }} onSubmitted={stopped} /> : null}
    </Card>
  )
}

const excludedAccess = {
  disputed: "Payment disputed · access paused",
  reversed: "Payment reversed · no access",
  restored: "Active this term only · no renewal",
}

function BuilderPlan({ where, plan, canPay, declined, sequence }: {
  readonly where: Where
  readonly plan: Plan
  readonly sequence: number | undefined
  readonly canPay: boolean
  readonly declined: boolean
}) {
  const { toast } = useToast()
  const { request, setRequest, onApproved, stopped } = usePlanRequest(sequence)
  const [submitting, setSubmitting] = useState<string>()
  const [code, setCode] = useState("")
  const [editing, setEditing] = useState(false)
  const { phase, seats, revision, renewing, quote, paidThrough } = plan
  const renewalAmount = plan.renewalAmount ?? planFee(renewing)
  const firstTerm = !renewing && !paidThrough
  const invalidCode = firstTerm && !!code && !Schema.is(InviteCode)(code)
  const eligible = seats.filter((seat) => !seat.exclusion).length
  const additional = eligible - renewing
  const settled = phase === "ready" || phase === "failed" || phase === "quoted"
  const replaced = typeof request === "object" && request.sequence > 0 && sequence !== undefined &&
    sequence > request.sequence && (phase === "ready" || (quote !== undefined && quote.quoteId !== request.quoteId))
  const waiting = request === "stopping" ? settled : request === "requesting" || request === "uncertain" || (submitting && (phase !== "quoted" || quote?.quoteId !== submitting)) ||
    (request && !replaced && additional > 0 && phase !== "failed" && phase !== "review" && phase !== "ending" &&
    (request.quoteId !== quote?.quoteId || (request.approved && phase === "quoted")))
  const getQuote = async () => {
    if (!canPay || waiting || invalidCode) return
    setRequest("requesting")
    const outcome = await attempt(where.runtime, launchTool(where.viewer.id, "billing_quotePlan", { org: where.org, revision, ...(firstTerm && code ? { code } : {}) }))
    const reply = outcome.kind === "ok" && outcome.value.kind === "done" ? outcome.value : undefined
    const receipt = reply && quoteReceipt(reply.value)
    if (reply && receipt?._tag === "Some") {
      setEditing(false)
      setRequest({ quoteId: receipt.value.quoteId, approved: false, sequence: reply.seq })
      return
    }
    setRequest(undefined)
    const fallback = "Could not confirm the plan quote. Try again."
    toast({ title: replyFailureMessage(outcome, fallback) ?? fallback, variant: "danger" })
  }

  const terms = !waiting && quote && !quote.offer && quote.builders === eligible && quote.added === additional &&
    showPlanTerms(phase, !editing) ? quote : undefined
  const checkout = phase === "checkout" && terms ? stripeCheckoutUrl(plan) : undefined
  const renewalDue = declined && phase === "pending" && !quote && !paidThrough
  const payment = useInvoicePayment(where, plan, declined, terms)
  const canRequest = canPay && additional > 0 && (phase === "ready" || phase === "failed" || (phase === "quoted" && editing))
  const discount = terms?.discount ?? plan.discount
  const status = request === "uncertain" ? "Could not confirm the plan change. Refresh to check the plan."
    : waiting ? "Waiting for the latest plan details…"
    : phase === "quoting" ? "Getting the price from Stripe…"
    : renewalDue && !canPay ? "An Owner or Billing member can pay the renewal invoice in an active workspace."
    : renewalDue && !payment ? "The renewal invoice is unavailable. Refresh billing or contact support."
    : renewalDue ? "Generation and included points resume when Stripe confirms payment."
    : payment ? "Complete payment on Stripe to activate the new builder seats."
    : phase === "starting" || phase === "pending" ? "Waiting for Stripe to confirm payment. Paid access hasn’t changed."
    : phase === "updating" ? "Updating the renewal with Stripe…"
    : phase === "ending" && plan.endingAt ? `Renewal is off. Paid access and remaining included points last until ${new Date(plan.endingAt).toLocaleString()}. You can restart after the term ends and Stripe confirms cancellation.`
    : phase === "review" ? "This subscription needs a support review. Check with support before paying again."
    : plan.belowMinimum ? "Your renewal is below $0.50. Stripe may carry the balance to your next invoice. Contact support before your term ends."
    : phase === "failed" && firstTerm && code ? "Check the code and builder count. The discounted total must be $0 or at least $0.50."
    : phase === "failed" ? "The plan change failed. Check your billing details and try again."
    : phase === "checkout" && !checkout ? "Stripe Checkout is unavailable. Refresh to check the subscription."
    : phase === "quoted" && !terms && !editing ? "Waiting for a complete quote…"
    : !canPay && additional > 0 ? "An Owner or Billing member can approve this change."
    : undefined

  return (
    <Card className="gap-3" aria-label="Builder plan">
      <CardTitle>Builder plan</CardTitle>
      {plan.adjustment ? (
        <Alert variant="warn">
          {plan.adjustment === "dispute" ? "A payment is disputed. The affected builder seats and their unused points are on hold."
            : plan.adjustment === "review" ? "A partial subscription refund is under review. Contact support before changing the plan."
            : "A payment was reversed. Its builder access and unused points have been removed for this term."}
          {" "}Your wallet deposits are unchanged.
        </Alert>
      ) : null}
      <p className="text-sm">
        {usd(planPrice)} per builder each month adds {points(purchasedCredits(planPrice))} for generation, internal compute and hosting.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <ul className="space-y-1 text-sm">
          {seats.map((seat) => (
            <li key={seat.person} className="flex flex-wrap justify-between gap-2">
              <span className="min-w-0 break-words">{seat.name}</span>
              <output aria-label={`Paid access for ${seat.name}`} className="text-muted-foreground">
                {seat.exclusion ? excludedAccess[seat.exclusion] : seat.covered ? "Active" : terms ? "After payment" : "No paid seat"}
              </output>
            </li>
          ))}
        </ul>
        <dl className="grid grid-cols-[1fr_auto] content-start gap-2 text-sm tabular-nums">
          {renewing ? <><dt>{renewalDue ? "Renewal due" : "Currently renewing"} · {renewing}</dt><dd className="text-right">{usd(renewalAmount)}{renewalDue ? "" : "/mo"}</dd></> : null}
          {discount ? <><dt>Builder discount</dt><dd className="text-right">{discount.percent}% off {discount.months === 0 ? "every month" : discount.months === 1 ? "the first month" : `the first ${discount.months} months`}</dd></> : null}
          {paidThrough ? <><dt>Paid through</dt><dd className="text-right">{new Date(paidThrough).toLocaleDateString()}</dd></> : null}
          {terms ? <>
            <dt>{terms.periodEnd ? "Prorated charge" : "First month"} · {terms.added} new</dt>
            <dd className="text-right font-semibold">{usd(terms.amount)}</dd>
            <dt>Shared points added</dt><dd className="text-right">{points(terms.credit)}</dd>
            {terms.periodEnd && !paidThrough ? <><dt>Current term ends</dt><dd className="text-right">{new Date(terms.periodEnd).toLocaleDateString()}</dd></> : null}
            <dt>Renewal after payment · {terms.builders}</dt><dd className="text-right">{usd(terms.renewalAmount ?? planFee(terms.builders))}/mo</dd>
            {discount && discount.months > 0 ? <><dt>After discount ends</dt><dd className="text-right">{usd(planFee(terms.builders))}/mo</dd></> : null}
            <dt>Shared points at renewal</dt><dd className="text-right">{points(purchasedCredits(planFee(terms.builders)))}</dd>
          </> : null}
        </dl>
      </div>
      {status ? <p role="status" className="text-sm">{status}</p> : null}
      {waiting ? null : canRequest ? (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); void getQuote() }}>
          {firstTerm ? <PromotionInput code={code} setCode={setCode} /> : null}
          <Button type="submit">{renewing > 0 ? "Review prorated price" : "Get Builder quote"}</Button>
        </form>
      ) : canPay && phase === "quoted" && terms ? (
        <>
          <ApprovePlan key={JSON.stringify(terms)} where={where} revision={revision} quote={terms} onSubmitting={(busy) => setSubmitting(busy ? terms.quoteId : undefined)}
            onApproved={onApproved(terms.quoteId)} refresh={() => firstTerm && terms.discount && !code ? setEditing(true) : void getQuote()} />
          {firstTerm ? <Button variant="ghost" className="self-start" disabled={!!submitting} onClick={() => setEditing(true)}>{terms.discount ? "Change invite code" : "Add invite code"}</Button> : null}
        </>
      ) : canPay && checkout ? (
        <Button className="self-start" onClick={() => browserRedirect(checkout)}>Open Stripe Checkout</Button>
      ) : canPay && payment ? (
        <Button className="self-start" onClick={payment}>
          {renewalDue ? "Pay renewal on Stripe" : "Complete payment on Stripe"}
        </Button>
      ) : null}
      {canPay && !waiting && !submitting && settled && renewing > 0 && paidThrough ? (
        <StopRenewal key={phase} where={where} amount={renewalAmount} renewal={{ revision, periodEnd: paidThrough, renewing }}
          onSubmitted={stopped} />
      ) : null}
    </Card>
  )
}

export function BillingScreen({ where }: { readonly where: Where }) {
  const role = where.orgFrame?.role
  const canView = may(role, "billing")
  const live = useFrame(where.runtime, canView ? meterOf(where.org) : undefined, "missing")
  if (role === undefined) return <EmptyState title="Loading billing…" />
  if (!canView) return <EmptyState title="Billing is only visible to Owners, Admins, and Billing members." />
  if (live.kind === "waiting" || (live.kind === "value" && live.value.made === false && live.refreshing)) return <EmptyState title="Loading billing…" />
  if (live.kind === "failed" || live.value.made === false) return (
    <EmptyState title="Wallet information is unavailable.">
      <Button variant="outline" onClick={() => refreshFrame(where.runtime, meterOf(where.org))}>Try again</Button>
    </EmptyState>
  )

  const meter = live.value
  const { spentCents, capCents, month, balanceCents: walletCents, cost } = meter
  const latestRefund = meter.refunds?.latest
  const backing = walletCents === undefined ? undefined : walletCents + (meter.domainCash ?? 0)
  const cash = meter.refunds?.refundableCents
  const verifiedCash = cash !== undefined && Number.isSafeInteger(cash) && cash >= 0 && backing !== undefined && cash <= backing ? cash : undefined
  const committed = committedCents(meter)
  const capBadge = capAlertOf(committed, capCents)
  const active = walletActive(meter)
  const canTopUp = active && may(role, "topUp")
  const registration = meter.registration
  const pilotUsed = registration?.mode === "live" && liveRegistrationUsed(registration.orders)
  const domain = canTopUp && !where.orgFrame?.suspended && registration && registration.mode !== "disabled" &&
    !pilotUsed && canQuoteDomain(registration.wallet, role) ? registration.mode : undefined
  const legacySeats = meter.subscriptionIssued === -1 && !meter.builderPlan?.offer && meter.paidFor !== undefined && meter.paidFor > 0 ? meter.paidFor : undefined
  const legacy = meter.builderPlan && !meter.builderPlan.offer && (meter.builderPlan.renewing > 0 || meter.builderPlan.paidThrough !== undefined || legacySeats !== undefined || (meter.builderPlan.quote !== undefined && !meter.builderPlan.quote.offer))
  const canCaps = active && where.orgFrame?.phase === "Active" && !where.orgFrame.suspended && may(role, "caps")

  return (
    <div key={JSON.stringify([where.org, where.viewer.id])} className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      {canCaps ? <DealKeyNotice where={where} /> : null}
      {active ? <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Paid work pauses at zero points or a spending cap. {canTopUp ? "Add points, raise a reached cap, or pay a declined plan invoice to resume." : "Ask an Owner or Billing member to add points, raise a reached cap, or pay a declined plan invoice."}</p>
        <Button size="sm" variant="ghost" loading={live.refreshing} disabled={live.refreshing} onClick={() => refreshFrame(where.runtime, meterOf(where.org))}>Refresh billing</Button>
      </div> : null}
      {active && meter.builderPlan && !legacy ? <WorkspacePlanCard key={JSON.stringify([where.viewer.id, meter.builderPlan.revision, meter.builderPlan.offer, meter.builderPlan.nextOffer, meter.builderPlan.paidThrough])}
        where={where} plan={meter.builderPlan} sequence={meter.sequence} canPay={canTopUp && !where.orgFrame?.suspended} declined={meter.planDeclined === true} /> : null}
      {active && meter.builderPlan && legacy ? (
        <BuilderPlan key={JSON.stringify([
          where.viewer.id, meter.builderPlan.revision, meter.builderPlan.paidThrough, meter.builderPlan.renewing, meter.planDeclined,
          meter.builderPlan.seats.map((seat) => seat.exclusion),
        ])}
          where={where} plan={meter.builderPlan} sequence={meter.sequence} canPay={canTopUp && !where.orgFrame?.suspended} declined={meter.planDeclined === true} />
      ) : !meter.builderPlan && legacySeats !== undefined && meter.builders !== undefined && active ? (
        <Card className="gap-3">
          <CardTitle>Builder plan</CardTitle>
          <dl className="grid grid-cols-[1fr_auto] gap-2 text-sm tabular-nums">
            <dt>Builders on the team</dt><dd className="text-right">{meter.builders}</dd>
            <dt>Seats paid for this term</dt><dd className="text-right">{legacySeats}</dd>
            {meter.billers ? <><dt>Free Billing members</dt><dd className="text-right">{meter.billers}</dd></> : null}
            <dt>Monthly price if all builders subscribe</dt><dd className="text-right">{usd(planFee(meter.builders))}</dd>
            <dt>Monthly points if all builders subscribe</dt><dd className="text-right">{points(purchasedCredits(planFee(meter.builders)))}</dd>
          </dl>
          <p className="text-sm text-muted-foreground">
            {canTopUp ? "Builder checkout is unavailable right now. Try again later. Domain deposits are separate." :
              "An Owner or Billing member must approve the prorated price and points for each new builder. Generation starts once payment clears."}
          </p>
        </Card>
      ) : null}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">{month} settled spending</span>
              <strong className="text-3xl font-semibold tracking-tight tabular-nums">{points(spentCents)}</strong>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={capBadge.variant} dot>{capBadge.label}</Badge>
              {canCaps ? <ChangeCap key={meter.capCents} where={where} meter={meter} /> : null}
            </div>
          </div>
          <Progress value={committed} max={Math.max(1, capCents)} aria-label="Organization spend cap progress" />
          <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
            <span>Alerts at 50%, 80%, 100%</span>
            <span>{points(committed)} of {points(capCents)}</span>
          </div>
          {meter?.domainHoldCents ? <p className="text-xs text-muted-foreground">
            Includes {points(meter.domainHoldCents)} of the spending cap reserved for a pending domain order.
          </p> : null}
          <p className="text-sm text-muted-foreground">
            Usage and completed domain registrations count toward the cap. Registrations draw from domain deposits first, then legacy wallet points. They never use trial, subscription or pack points.
          </p>
          <dl className="grid grid-cols-[1fr_auto] gap-2 text-sm tabular-nums">
            {cost === undefined ? null : (
              <>
                <dt>Base points</dt><dd className="text-right">{points(cost.providerCents)}</dd>
                <dt>Markup</dt><dd className="text-right">{points(cost.markupCents)}</dd>
                {cost.machineAdjustmentCents === 0 ? null : (
                  <>
                    <dt>{cost.machineAdjustmentCents < 0 ? "Covered by Slop" : "Compute, model and device markup with rounding"}</dt>
                    <dd className="text-right">{points(cost.machineAdjustmentCents)}</dd>
                  </>
                )}
              </>
            )}
            {meter.cashSpentCents === undefined ? null : <><dt>Wallet share of spending</dt><dd className="text-right">{points(meter.cashSpentCents)}</dd></>}
            {meter.walletPaymentCents === undefined ? null : <><dt>Cash value of wallet share</dt><dd className="text-right">{usd(meter.walletPaymentCents)}</dd></>}
          </dl>
        </Card>

        <Card className="gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">Refundable cash</span>
              <strong className="text-3xl font-semibold tracking-tight tabular-nums" aria-label="Refundable cash">{verifiedCash !== undefined ? usd(verifiedCash) : "—"}</strong>
            </div>
            {domain ? <WalletPayment where={where} key={domain} domain={domain} /> : null}
          </div>
          <p className="text-sm text-muted-foreground">{pilotUsed ? "This organization has used its one live registration."
            : domain === "sandbox" ? "Domain deposits and registrations are simulated in this sandbox."
            : domain === "live" ? "New deposits only pay for domain registration. Unused cash from earlier purchases is included here."
            : "Unused cash from earlier purchases is included here."}</p>
          {meter?.domainHoldCents ? (
            <>
              <p role="status" className="text-sm text-muted-foreground">
                Refunds resume when the domain order settles or the hold is released.
              </p>
              <DomainHold where={where} meter={meter} />
            </>
          ) : canTopUp && backing !== undefined && backing > 0 ? (
            <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
              {meter.refunds === undefined ? (
                <p className="text-sm text-muted-foreground">Refund eligibility is unavailable.</p>
              ) : verifiedCash !== undefined && verifiedCash > 0 ? (
                <WalletPayment where={where} refundCents={verifiedCash} />
              ) : meter.refunds.refundableCents === 0 ? (
                <p className="text-sm text-muted-foreground">No refundable cash remains. Bonus, trial and included points are not refundable.</p>
              ) : (
                <p className="text-sm text-muted-foreground">This balance needs support review before a refund can be requested.</p>
              )}
            </div>
          ) : null}
          {latestRefund === undefined ? null : (
            <p className="text-sm text-muted-foreground" role="status">
              {latestRefund.status === "succeeded"
                ? `Stripe refunded ${usd(latestRefund.amount)}.`
                : latestRefund.status === "pending"
                  ? `Refund pending for ${usd(latestRefund.amount)}.`
                  : `Your ${usd(latestRefund.amount)} refund needs support review.`}
            </p>
          )}
          <dl className="grid grid-cols-[1fr_auto] gap-2 text-sm tabular-nums">
            <dt>Legacy wallet points</dt><dd className="text-right" aria-label="Wallet balance">{walletCents === undefined ? "—" : points(walletCents)}</dd>
            {walletCents !== undefined && meter.trialCreditCents !== undefined && meter.includedCents !== undefined ? <>
              <dt>Total points remaining</dt><dd className="text-right" aria-label="Total points remaining">{points(walletCents + meter.trialCreditCents + meter.includedCents)}</dd>
            </> : null}
            <FreeAllowance freePromptsUsed={meter.freePromptsUsed} freeSecondsUsed={meter.freeSecondsUsed} />
            {meter.trialCreditCents === undefined ? null : <>
              <dt>Trial points remaining{meter.trialDaysLeft === undefined ? "" : ` · ${meter.trialDaysLeft}d left`}</dt>
              <dd className="text-right">{points(meter.trialCreditCents)}</dd>
            </>}
            {meter.includedCents === undefined ? null : <><dt>Included points remaining</dt><dd className="text-right">{points(meter.includedCents)}</dd></>}
            {meter.planChargedCents === undefined ? null : <><dt>Plan charged{legacySeats === undefined ? "" : ` · ${legacySeats} ${legacySeats === 1 ? "builder" : "builders"}`}</dt><dd className="text-right">{usd(meter.planChargedCents)}</dd></>}
          </dl>
          {canTopUp && !where.orgFrame?.suspended && (meter.builderPlan?.paidThrough || meter.builderPlan?.endingAt || (meter.planDeclined && meter.builderPlan?.offer)) ? <ManagePaymentMethod key={JSON.stringify([where.viewer.id, meter.builderPlan.revision, meter.builderPlan.paidThrough, meter.builderPlan.endingAt])} where={where} /> : null}
          {!active ? <p role="status">This wallet is inactive.</p> : meter.planDeclined ? <p role="status">Plan payment declined. Builds are paused.</p> : null}
        </Card>
      </div>
      {active && where.orgFrame?.phase === "Active" && !where.orgFrame.suspended && meter.businessReports ? (
        <TeamSpending key={JSON.stringify([where.org, where.viewer.id, role, meter.businessReports])}
          where={where} through={meter.businessReports.through} />
      ) : null}
      <UsageCard meter={meter} />
      {meter.receipts?.length ? <RecentUsage key={where.org} receipts={meter.receipts} projects={where.projects} /> : null}
      <ProjectCaps key={JSON.stringify([where.org, where.viewer.id, role])} where={where} meter={meter} canEdit={canCaps} />
      {meter.invoices?.length ? (
        <Card className="gap-3 p-0">
          <CardTitle className="px-4 pt-4">Subscription invoices</CardTitle>
          <p className="px-4 text-sm text-muted-foreground">Point grants include adjustments for refunds and disputes. Spending and expiration affect the balance separately.</p>
          <InvoiceTable label="Subscription invoices" invoices={meter.invoices} />
        </Card>
      ) : null}
    </div>
  )
}
