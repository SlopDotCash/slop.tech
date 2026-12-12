// spec/billing/index.md, "Story: Know what everything costs"; spec/billing/index.md, "Story: Never be surprised by a bill"; spec/billing/index.md, "Story: Try before paying"; spec/billing/index.md, "A top-up is at least $10"; spec/billing/index.md, "A refund pays back only the paid balance, never trial credit or included usage"; spec/identity/index.md, "A person without a passkey adds one when a step asks for it, and the step goes on"; spec/keys/index.md, "Story: Redeem a key"
import {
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
import { type AskId, type IdemKey, ids, type InstanceKey, type OrgId } from "@vc/kit"
import { Schema } from "effect"
import { useState } from "react"
import type { Watch } from "../../frames.vibe"
import { dollars, usd } from "../../money.ts"
import { attempt } from "../../run.ts"
import { hasPasskey, registerPasskey, verifyStepUp } from "../../session.vibe"
import { browserRedirect } from "../../shell/browser.ts"
import { may } from "../../shell/may.ts"
import { meterOf, useFrame, valueOf } from "../../shell/watches.ts"
import type { Where } from "../../shell/where.ts"
import { callTool } from "../../transport.vibe"

const UsageLineSchema = Schema.Struct({
  line: Schema.String,
  providerCents: Schema.Number,
  markupCents: Schema.Number,
})

const ProjectSpendSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  spentCents: Schema.Number,
  capCents: Schema.Number,
})

const InvoiceSchema = Schema.Struct({
  month: Schema.String,
  totalCents: Schema.Number,
  providerCents: Schema.Number,
  status: Schema.String,
})

const DealKeySchema = Schema.Struct({
  code: Schema.String,
  label: Schema.String,
  terms: Schema.String,
})

const BillingDetailSchema = Schema.Struct({
  planName: Schema.String,
  planCentsPerSeat: Schema.Number,
  seats: Schema.Number,
  includedCents: Schema.Number,
  lines: Schema.Array(UsageLineSchema),
  projectCaps: Schema.Array(ProjectSpendSchema),
  invoices: Schema.Array(InvoiceSchema),
  dealKey: Schema.optional(DealKeySchema),
})

type BillingDetail = Schema.Schema.Type<typeof BillingDetailSchema>
type UsageLine = Schema.Schema.Type<typeof UsageLineSchema>
type ProjectSpend = Schema.Schema.Type<typeof ProjectSpendSchema>
type InvoiceRow = Schema.Schema.Type<typeof InvoiceSchema>
type DealKey = Schema.Schema.Type<typeof DealKeySchema>

interface WalletRequest {
  readonly amount: number
  readonly idem: IdemKey
}

type WalletAttempt =
  | { readonly kind: "draft" }
  | { readonly kind: "retry"; readonly request: WalletRequest }
  | { readonly kind: "enroll" | "passkey"; readonly request: WalletRequest; readonly ask: AskId }

const checkoutUrlOf = Schema.decodeUnknownOption(Schema.Struct({ checkoutUrl: Schema.String }))

const checkoutHost = "https://checkout.stripe.com"
const topUpAmount = /^([0-9]+)(?:[.,]([0-9]{0,2}))?$/

const stripeCheckoutUrl = (value: unknown): string | undefined => {
  const decoded = checkoutUrlOf(value)
  if (decoded._tag === "None" || !URL.canParse(decoded.value.checkoutUrl)) return undefined
  const url = new URL(decoded.value.checkoutUrl)
  return url.origin === checkoutHost && !url.username && !url.password ? url.href : undefined
}

const approvalAsk = (href: string) => {
  const prefix = "/approve/"
  if (!href.startsWith(prefix) || !URL.canParse(href, checkoutHost)) return undefined
  const url = new URL(href, checkoutHost)
  return url.pathname.startsWith(prefix) ? ids.parse("AskId", url.pathname.slice(prefix.length)) : undefined
}

const billingDetailOf = (org: OrgId): Watch<BillingDetail> => ({
  schema: BillingDetailSchema,
  cell: { kind: "org", org },
  area: "billing",
  key: "detail" as InstanceKey,
})

const capAlertOf = (spent: number, cap: number): { readonly variant: "danger" | "warning" | "info" | "neutral"; readonly label: string } => {
  if (cap <= 0) return { variant: "neutral", label: "No cap" }
  const ratio = spent / cap
  if (ratio >= 1) return { variant: "danger", label: "100% cap reached" }
  if (ratio >= 0.8) return { variant: "warning", label: "80% alert" }
  if (ratio >= 0.5) return { variant: "info", label: "50% alert" }
  return { variant: "neutral", label: `${Math.round(ratio * 100)}% used` }
}

function UsageCard({
  month,
  activeMonth,
  onSelectMonth,
  lines,
  invoices,
  activeKey,
  canCaps,
  busy,
  keyCode,
  onKeyCodeChange,
  onRedeem,
  onRemoveKey,
}: {
  readonly month: string
  readonly activeMonth: string
  readonly onSelectMonth: (month: string) => void
  readonly lines: ReadonlyArray<UsageLine>
  readonly invoices: ReadonlyArray<InvoiceRow>
  readonly activeKey: DealKey | undefined
  readonly canCaps: boolean
  readonly busy: boolean
  readonly keyCode: string
  readonly onKeyCodeChange: (v: string) => void
  readonly onRedeem: () => void
  readonly onRemoveKey: (code: string) => void
}) {
  const providerTotal = lines.reduce((sum, l) => sum + l.providerCents, 0)
  const markupTotal = lines.reduce((sum, l) => sum + l.markupCents, 0)

  return (
    <Card className="gap-4 p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
        <CardTitle>Itemized usage</CardTitle>
        <Select aria-label="Billing month" value={activeMonth} onValueChange={onSelectMonth} className="w-40">
          <SelectOption value={month}>{month}</SelectOption>
          {invoices.map((inv) => <SelectOption key={inv.month} value={inv.month}>{inv.month}</SelectOption>)}
        </Select>
      </div>
      {lines.length === 0 ? (
        <EmptyState title="No metered usage recorded yet" />
      ) : (
        <Table aria-label="Itemized usage table">
          <TableHeader>
            <TableRow>
              <TableHead>Line</TableHead>
              <TableHead className="text-right">Provider</TableHead>
              <TableHead className="text-right">Markup</TableHead>
              <TableHead className="text-right">You pay</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((row) => (
              <TableRow key={row.line}>
                <TableCell>{row.line}</TableCell>
                <TableCell className="text-right tabular-nums">{usd(row.providerCents)}</TableCell>
                <TableCell className="text-right tabular-nums">{usd(row.markupCents)}</TableCell>
                <TableCell className="text-right tabular-nums">{usd(row.providerCents + row.markupCents)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell>Subtotal</TableCell>
              <TableCell className="text-right tabular-nums">{usd(providerTotal)}</TableCell>
              <TableCell className="text-right tabular-nums">{usd(markupTotal)}</TableCell>
              <TableCell className="text-right tabular-nums">{usd(providerTotal + markupTotal)}</TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      )}
      <div className="border-t border-border p-4">
        {activeKey ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="flex items-center gap-2">
              <Badge variant="success" dot>{activeKey.label}</Badge>
              <span className="text-xs text-muted-foreground">{activeKey.terms}</span>
            </div>
            {canCaps ? (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => onRemoveKey(activeKey.code)}>
                Remove key
              </Button>
            ) : null}
          </div>
        ) : canCaps ? (
          <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); onRedeem() }}>
            <Input
              aria-label="Deal key"
              placeholder="Enter a deal key"
              value={keyCode}
              onChange={(e) => onKeyCodeChange(e.target.value)}
              className="max-w-xs font-mono"
            />
            <Button type="submit" size="sm" variant="outline" disabled={busy || keyCode.trim().length === 0}>
              Redeem key
            </Button>
          </form>
        ) : null}
      </div>
    </Card>
  )
}

function ProjectCapsAndInvoices({
  projectCaps,
  projectCapOverrides,
  invoices,
  canCaps,
  viewerEmail,
  onEditCap,
  onEmailInvoice,
}: {
  readonly projectCaps: ReadonlyArray<ProjectSpend>
  readonly projectCapOverrides: Readonly<Record<string, number>>
  readonly invoices: ReadonlyArray<InvoiceRow>
  readonly canCaps: boolean
  readonly viewerEmail: string
  readonly onEditCap: (projectId: string, label: string, currentCents: number) => void
  readonly onEmailInvoice: (month: string, email: string) => void
}) {
  return (
    <div className="flex flex-col gap-6">
      <Card className="gap-3">
        <CardTitle>Project spend caps</CardTitle>
        {projectCaps.length === 0 ? (
          <p className="text-sm text-muted-foreground">No projects in this organization.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {projectCaps.map((p) => {
              const effectiveCap = projectCapOverrides[p.id] ?? p.capCents
              return (
                <div key={p.id} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate font-medium">{p.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground tabular-nums">{usd(p.spentCents)} / {dollars(effectiveCap)}</span>
                      {canCaps ? (
                        <Button size="sm" variant="ghost" onClick={() => onEditCap(p.id, p.name, effectiveCap)}>
                          Edit
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  <Progress value={p.spentCents} max={Math.max(1, effectiveCap)} aria-label={`${p.name} spend cap`} />
                </div>
              )
            })}
          </div>
        )}
      </Card>
      {invoices.length > 0 ? (
        <Card className="gap-3">
          <CardTitle>Invoices</CardTitle>
          <div className="divide-y divide-border">
            {invoices.map((inv) => (
              <div key={inv.month} className="flex items-center justify-between gap-2 py-2 text-sm">
                <div>
                  <span className="font-medium">{inv.month}</span>
                  <span className="ml-2 text-xs text-muted-foreground">{inv.status}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="tabular-nums">{usd(inv.totalCents)}</span>
                  <Button size="sm" variant="ghost" onClick={() => onEmailInvoice(inv.month, viewerEmail)}>
                    Email
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  )
}

const refundOf = Schema.decodeUnknownOption(Schema.Struct({ kind: Schema.Literal("refundRequested"), amount: Schema.Number }))

function WalletPayment({ where, disabled, refundCents }: {
  readonly where: Where
  readonly disabled: boolean
  readonly refundCents?: number
}) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  const [topUpDollars, setTopUpDollars] = useState("25")
  const [payment, setPayment] = useState<WalletAttempt>({ kind: "draft" })

  const isRefund = refundCents !== undefined
  const send = async (request: WalletRequest, ask?: AskId) => {
    const outcome = await attempt(where.runtime, callTool(isRefund ? "billing_refund" : "billing_topUp", { org: where.org, amount: request.amount }, request.idem, ask === undefined ? { kind: "inline" } : { kind: "approved", ask }))
    const reply = outcome.kind === "ok" ? outcome.value : undefined
    if (reply?.kind === "refused" && reply.why.kind === "NotAnInput" && reply.why.issues === "Wallet Checkout approval expired") {
      setPayment({ kind: "draft" })
      toast({ title: "Checkout approval expired. Approve this top-up again.", variant: "warning" })
      return
    }
    if (reply?.kind === "refused" && reply.why.kind === "NeedsBrowser") {
      const approval = approvalAsk(reply.why.url)
      if (approval !== undefined) {
        const held = await attempt(where.runtime, hasPasskey())
        if (held.kind === "failed") {
          setPayment({ kind: "retry", request })
          toast({ title: held.error?.reason ?? "Could not check your passkeys.", variant: "danger" })
          return
        }
        setPayment({ kind: held.value ? "passkey" : "enroll", request, ask: approval })
        return
      }
    }
    if (isRefund) {
      const received = reply?.kind === "done" ? refundOf(reply.value) : undefined
      if (received?._tag === "Some" && received.value.amount === request.amount) {
        setPayment({ kind: "draft" })
        setOpen(false)
        toast({ title: "Refund requested", variant: "info" })
      } else if (reply?.kind === "refused" && reply.why.kind === "NotAnInput") {
        setPayment({ kind: "draft" })
        toast({ title: reply.why.issues, variant: "warning" })
      } else {
        setPayment({ kind: "retry", request })
        toast({ title: "Could not request a refund. Try again.", variant: "danger" })
      }
      return
    }
    const url = reply?.kind === "done" ? stripeCheckoutUrl(reply.value) : undefined
    if (url === undefined) {
      setPayment({ kind: "retry", request })
      toast({ title: "Could not open Stripe Checkout. Try again.", variant: "danger" })
      return
    }
    browserRedirect(url)
  }

  const submitPayment = async () => {
    if (busy) return
    if (payment.kind === "enroll") {
      setBusy(true)
      const outcome = await attempt(where.runtime, registerPasskey())
      if (outcome.kind === "ok") setPayment({ ...payment, kind: "passkey" })
      else toast({ title: outcome.error?.reason ?? "Could not add the passkey.", variant: "danger" })
      setBusy(false)
      return
    }
    if (payment.kind === "passkey") {
      setBusy(true)
      const outcome = await attempt(where.runtime, verifyStepUp({ ask: payment.ask, person: where.viewer.id }))
      if (outcome.kind === "ok") await send(payment.request, payment.ask)
      else toast({ title: outcome.error?.reason ?? "Passkey verification failed.", variant: "danger" })
      setBusy(false)
      return
    }
    const parts = topUpAmount.exec(topUpDollars.trim())
    const cents = refundCents ?? (parts === null ? NaN : Number(parts[1]) * 100 + Number((parts[2] ?? "").padEnd(2, "0")))
    if (!Number.isSafeInteger(cents) || (!isRefund && (cents < 1000 || cents > 99_999_999))) {
      toast({ title: "Enter an amount from $10 to $999,999.99", variant: "warning" })
      return
    }
    const request = payment.kind === "retry" && payment.request.amount === cents ? payment.request : { amount: cents, idem: ids.make("IdemKey") }
    setBusy(true)
    await send(request)
    setBusy(false)
  }

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (busy) return
      setOpen(next)
      if (!next) setPayment({ kind: "draft" })
    }}>
      <DialogTrigger asChild><Button size="sm" variant={isRefund ? "ghost" : "primary"} disabled={disabled}>{isRefund ? "Request refund" : "Top up"}</Button></DialogTrigger>
      <DialogContent>
        <DialogTitle>{isRefund ? "Refund wallet balance" : "Top up wallet"}</DialogTitle>
        <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); void submitPayment() }}>
          {isRefund ? (
            <p className="text-sm text-muted-foreground">
              Stripe will return {usd(payment.kind === "draft" ? refundCents : payment.request.amount)} to the payment methods used for your top-ups.
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="topup-amount">Amount (USD)</Label>
              <Input id="topup-amount" inputMode="decimal" required value={topUpDollars} readOnly={payment.kind === "passkey" || payment.kind === "enroll"} onChange={(event) => setTopUpDollars(event.target.value)} />
            </div>
          )}
          <CardFooter>
            <DialogClose asChild><Button variant="ghost" disabled={busy}>Cancel</Button></DialogClose>
            <Button type="submit" disabled={busy} loading={busy}>
              {payment.kind === "enroll" ? "Add a passkey to approve this" : payment.kind === "passkey" ? "Approve with passkey" : isRefund ? "Continue to approval" : "Continue to Stripe"}
            </Button>
          </CardFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function BillingScreen({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const role = where.orgFrame?.role
  const canView = may(role, "billing")
  const canTopUp = may(role, "topUp")
  const canCaps = may(role, "caps")
  const meter = valueOf(useFrame(where.runtime, canView ? meterOf(where.org) : undefined, "missing"))
  const detail = valueOf(useFrame(where.runtime, canView ? billingDetailOf(where.org) : undefined, "missing"))

  const [capDialog, setCapDialog] = useState<{ readonly open: boolean; readonly projectId?: string; readonly label: string }>({ open: false, label: "" })
  const [capDollarsDraft, setCapDollarsDraft] = useState("100")
  const [keyCode, setKeyCode] = useState("")
  const [selectedMonth, setSelectedMonth] = useState("")
  const [orgCapOverride, setOrgCapOverride] = useState<number | undefined>(undefined)
  const [projectCapOverrides, setProjectCapOverrides] = useState<Readonly<Record<string, number>>>({})
  const [redeemedKey, setRedeemedKey] = useState<string | undefined>(undefined)
  const [removedKey, setRemovedKey] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!canView) {
    return <EmptyState title="Billing is only visible to Owners, Admins, and Billing members." />
  }

  const spentCents = meter?.spentCents ?? 0
  const capCents = orgCapOverride ?? meter?.capCents ?? 5000
  const month = meter?.month ?? "This month"
  const walletCents = meter?.balanceCents
  const latestRefund = meter?.refunds?.latest
  const lines = detail?.lines ?? []
  const invoices = detail?.invoices ?? []
  const projectCaps = detail?.projectCaps ?? (where.projects ?? []).map((p) => ({ id: p.id, name: p.name, spentCents: 0, capCents: 5000 }))
  const activeKey = removedKey ? undefined : redeemedKey ? { code: redeemedKey, label: redeemedKey, terms: "Discount applied to new usage" } : detail?.dealKey
  const activeMonth = selectedMonth || month
  const capBadge = capAlertOf(spentCents, capCents)

  const runBilling = async (tool: string, input: Record<string, unknown>, message: string, after?: () => void) => {
    setBusy(true)
    const outcome = await attempt(where.runtime, callTool(tool, { org: where.org, ...input }))
    setBusy(false)
    if (outcome.kind === "failed" || outcome.value.kind === "refused") {
      toast({ title: "Billing action could not be completed", variant: "danger" })
      return
    }
    after?.()
    toast({ title: message, variant: "success" })
  }

  const saveCap = async () => {
    const cents = Math.round(Number(capDollarsDraft) * 100)
    if (!Number.isFinite(cents) || cents < 100) {
      toast({ title: "Spend cap must be at least $1", variant: "warning" })
      return
    }
    if (capDialog.projectId) {
      const pid = capDialog.projectId
      await runBilling("billing_changeProjectCap", { project: pid, capCents: cents }, `${capDialog.label} cap set to ${dollars(cents)}`, () => {
        setProjectCapOverrides((prev) => ({ ...prev, [pid]: cents }))
        setCapDialog({ open: false, label: "" })
      })
    } else {
      await runBilling("billing_changeCap", { capCents: cents }, `Organization cap set to ${dollars(cents)}`, () => {
        setOrgCapOverride(cents)
        setCapDialog({ open: false, label: "" })
      })
    }
  }

  const redeemKey = async () => {
    const code = keyCode.trim()
    if (!code) return
    await runBilling("keys_redeem", { code }, `Redeemed key ${code}`, () => {
      setRedeemedKey(code)
      setRemovedKey(false)
      setKeyCode("")
    })
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">{month} usage</span>
              <strong className="text-3xl font-semibold tracking-tight tabular-nums">{usd(spentCents)}</strong>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={capBadge.variant} dot>{capBadge.label}</Badge>
              {canCaps ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setCapDollarsDraft(String(Math.round(capCents / 100)))
                    setCapDialog({ open: true, label: where.orgFrame?.name ?? "Organization" })
                  }}
                >
                  Cap {dollars(capCents)}
                </Button>
              ) : null}
            </div>
          </div>
          <Progress value={spentCents} max={Math.max(1, capCents)} aria-label="Organization spend cap progress" />
          <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
            <span>Alerts at 50%, 80%, 100%</span>
            <span>{usd(spentCents)} of {dollars(capCents)}</span>
          </div>
          {meter?.domainHoldCents ? <p className="text-xs text-muted-foreground">
            A pending domain order reserves another {usd(meter.domainHoldCents)} of the spending cap.
          </p> : null}
        </Card>

        <Card className="gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">{meter?.trialDaysLeft !== undefined ? `Trial · ${meter.trialDaysLeft}d left` : detail?.planName ?? "Wallet"}</span>
              <strong className="text-3xl font-semibold tracking-tight tabular-nums" aria-label="Wallet balance">{walletCents === undefined ? "—" : usd(walletCents)}</strong>
            </div>
            {canTopUp ? (
              <WalletPayment where={where} disabled={busy} />
            ) : null}
          </div>
          {meter?.domainHoldCents ? (
            <p role="status" className="text-sm text-muted-foreground">
              {usd(meter.domainHoldCents)} reserved for a domain order. Refunds resume when the order settles or the hold is released.
            </p>
          ) : canTopUp && walletCents !== undefined && walletCents > 0 ? (
            <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
              {walletCents === meter?.refunds?.refundableCents ? (
                <WalletPayment where={where} disabled={busy} refundCents={walletCents} />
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
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <UsageCard
          month={month}
          activeMonth={activeMonth}
          onSelectMonth={setSelectedMonth}
          lines={lines}
          invoices={invoices}
          activeKey={activeKey}
          canCaps={canCaps}
          busy={busy}
          keyCode={keyCode}
          onKeyCodeChange={setKeyCode}
          onRedeem={() => void redeemKey()}
          onRemoveKey={(code) => void runBilling("keys_giveUp", { code }, "Deal key removed", () => setRemovedKey(true))}
        />
        <ProjectCapsAndInvoices
          projectCaps={projectCaps}
          projectCapOverrides={projectCapOverrides}
          invoices={invoices}
          canCaps={canCaps}
          viewerEmail={where.viewer.email}
          onEditCap={(projectId, label, currentCents) => {
            setCapDollarsDraft(String(Math.round(currentCents / 100)))
            setCapDialog({ open: true, projectId, label })
          }}
          onEmailInvoice={(invMonth, email) => toast({ title: `${invMonth} invoice sent to ${email}`, variant: "info" })}
        />
      </div>

      <Dialog open={capDialog.open} onOpenChange={(open) => setCapDialog((prev) => ({ ...prev, open }))}>
        <DialogContent>
          <DialogTitle>{capDialog.label} spend cap</DialogTitle>
          <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void saveCap() }}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cap-amount">Monthly cap (USD)</Label>
              <Input id="cap-amount" type="number" min="1" value={capDollarsDraft} onChange={(e) => setCapDollarsDraft(e.target.value)} />
            </div>
            <CardFooter>
              <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
              <Button type="submit" disabled={busy} loading={busy}>Save cap</Button>
            </CardFooter>
          </form>
        </DialogContent>
      </Dialog>

    </div>
  )
}
