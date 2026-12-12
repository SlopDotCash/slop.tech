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
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
  useToast,
} from "@repo/ui"
import { includedPerBuilder, minimumTopUp, planFee } from "@vc/billing"
import { type AskId, type IdemKey, ids, type InstanceKey, type OrgId } from "@vc/kit"
import { Schema } from "effect"
import { useState } from "react"
import type { MeterFrame, Watch } from "../../frames.vibe"
import { usd } from "../../money.ts"
import { replyFailureMessage } from "../../projects.ts"
import { attempt } from "../../run.ts"
import { hasPasskey, registerPasskey, verifyStepUp } from "../../session.vibe"
import { browserRedirect } from "../../shell/browser.ts"
import { may, walletActive } from "../../shell/may.ts"
import { meterOf, useFrame, valueOf } from "../../shell/watches.ts"
import type { Where } from "../../shell/where.ts"
import { callTool } from "../../transport.vibe"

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
const dollarAmount = /^([0-9]+)(?:[.,]([0-9]{0,2}))?$/

const amountCents = (value: string) => {
  const parts = dollarAmount.exec(value.trim())
  return parts === null ? NaN : Number(parts[1]) * 100 + Number((parts[2] ?? "").padEnd(2, "0"))
}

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

const capAlertOf = (spent: number, cap: number): { readonly variant: "danger" | "warning" | "info" | "neutral"; readonly label: string } => {
  if (cap <= 0) return { variant: "neutral", label: "No cap" }
  const ratio = spent / cap
  if (ratio >= 1) return { variant: "danger", label: "100% cap reached" }
  if (ratio >= 0.8) return { variant: "warning", label: "80% alert" }
  if (ratio >= 0.5) return { variant: "info", label: "50% alert" }
  return { variant: "neutral", label: `${Math.round(ratio * 100)}% used` }
}

const capOf = Schema.decodeUnknownOption(Schema.Struct({ cap: Schema.Int }))

function ChangeCap({ where, capCents }: { readonly where: Where; readonly capCents: number }) {
  const { toast } = useToast()
  const [draft, setDraft] = useState("")
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)

  const saveCap = async () => {
    if (busy) return
    const cap = amountCents(draft)
    if (!Number.isSafeInteger(cap) || cap <= 0) {
      toast({ title: "Enter a positive amount with up to two decimal places.", variant: "warning" })
      return
    }
    if (cap === capCents) {
      setOpen(false)
      return
    }
    setBusy(true)
    const outcome = await attempt(where.runtime, callTool("billing_changeCap", { org: where.org, cap }))
    setBusy(false)
    const saved = outcome.kind === "ok" && outcome.value.kind === "done" ? capOf(outcome.value.value) : undefined
    if (saved?._tag !== "Some" || saved.value.cap !== cap) {
      const fallback = "Could not confirm the new organization cap."
      toast({ title: replyFailureMessage(outcome, fallback) ?? fallback, variant: "danger" })
      return
    }
    setOpen(false)
    toast({ title: `Organization cap set to ${usd(cap)}`, variant: "success" })
  }

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (busy) return
      if (next) setDraft((capCents / 100).toFixed(2))
      setOpen(next)
    }}>
      <DialogTrigger asChild><Button size="sm" variant="outline">Cap {usd(capCents)}</Button></DialogTrigger>
      <DialogContent>
        <DialogTitle>{where.orgFrame?.name ?? "Organization"} spend cap</DialogTitle>
        <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); void saveCap() }}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cap-amount">Monthly cap (USD)</Label>
            <Input id="cap-amount" inputMode="decimal" required value={draft} disabled={busy} onChange={(event) => setDraft(event.target.value)} />
          </div>
          <CardFooter>
            <DialogClose asChild><Button variant="ghost" disabled={busy}>Cancel</Button></DialogClose>
            <Button type="submit" disabled={busy} loading={busy}>Save cap</Button>
          </CardFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const Deal = Schema.Struct({
  held: Schema.Boolean,
  label: Schema.String,
  kind: Schema.Literals(["Percent", "Unlimited"]),
  percent: Schema.Int,
  allowance: Schema.Int,
})
const dealOf = (org: OrgId): Watch<Schema.Schema.Type<typeof Deal>> => ({
  schema: Deal,
  cell: { kind: "org", org },
  area: "keys",
  key: "" as InstanceKey,
})

function DealKey({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const [keyCode, setKeyCode] = useState("")
  const [busy, setBusy] = useState(false)
  const deal = valueOf(useFrame(where.runtime, dealOf(where.org), "missing"))
  if (deal === undefined) return null

  const submit = async () => {
    const code = keyCode.trim()
    if (busy || (!deal.held && !code)) return
    setBusy(true)
    const outcome = await attempt(where.runtime, deal.held
      ? callTool("keys_giveUp", { org: where.org })
      : callTool("keys_redeem", { org: where.org, code }))
    setBusy(false)
    const saved = outcome.kind === "ok" && outcome.value.kind === "done" ? Schema.decodeUnknownOption(Deal)(outcome.value.value) : undefined
    if (saved?._tag !== "Some" || saved.value.held === deal.held) {
      const fallback = deal.held ? "Could not remove the key." : "Could not redeem the key."
      toast({ title: replyFailureMessage(outcome, fallback) ?? fallback, variant: "danger" })
      return
    }
    setKeyCode("")
  }

  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => { event.preventDefault(); void submit() }}>
      {deal.held ? (
        <>
          <Badge variant="success" dot>{deal.label}</Badge>
          <span className="text-xs text-muted-foreground">
            {deal.kind === "Percent" ? `${deal.percent}% off plan and markup` : `${usd(deal.allowance)} usage allowance`}
          </span>
        </>
      ) : (
        <Input aria-label="Deal key" placeholder="Enter a deal key" value={keyCode} disabled={busy} onChange={(event) => setKeyCode(event.target.value)} className="max-w-xs font-mono" />
      )}
      <Button type="submit" size="sm" variant="outline" disabled={busy || (!deal.held && !keyCode.trim())}>
        {deal.held ? "Remove key" : "Redeem key"}
      </Button>
    </form>
  )
}

function UsageCard({ meter }: { readonly meter: MeterFrame }) {
  const lines = meter.lines ?? []
  const providerTotal = lines.reduce((sum, row) => sum + row.providerCents, 0)
  const markupTotal = lines.reduce((sum, row) => sum + row.markupCents, 0)

  return (
    <Card className="gap-4 p-0">
      <CardTitle className="px-4 pt-4">{meter.month} usage breakdown</CardTitle>
      {lines.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-muted-foreground">Itemized usage is unavailable for this month.</p>
      ) : (
        <Table aria-label="Itemized usage table">
          <TableHeader>
            <TableRow>
              <TableHead>Line</TableHead>
              <TableHead className="text-right">Provider</TableHead>
              <TableHead className="text-right">{meter.cost?.machineAdjustmentCents ? "Adjustment" : "Markup"}</TableHead>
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
    </Card>
  )
}

function ProjectCapsAndInvoices({ projectCaps = [], invoices = [] }: Pick<MeterFrame, "projectCaps" | "invoices">) {
  return (
    <>
      {projectCaps.length > 0 ? (
        <Card className="gap-3">
          <CardTitle>Project spend caps</CardTitle>
          {projectCaps.map((project) => (
            <div key={project.id} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate font-medium">{project.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{usd(project.spentCents)} / {usd(project.capCents)}</span>
              </div>
              <Progress value={project.spentCents} max={Math.max(1, project.capCents)} aria-label={`${project.name} spend cap`} />
            </div>
          ))}
        </Card>
      ) : null}
      {invoices.length > 0 ? (
        <Card className="gap-3">
          <CardTitle>Invoices</CardTitle>
          <div className="divide-y divide-border">
            {invoices.map((invoice) => (
              <div key={invoice.month} className="flex items-center justify-between gap-2 py-2 text-sm">
                <div>
                  <span className="font-medium">{invoice.month}</span>
                  <span className="ml-2 text-xs text-muted-foreground">{invoice.status}</span>
                </div>
                <span className="tabular-nums">{usd(invoice.totalCents)}</span>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
    </>
  )
}

const refundOf = Schema.decodeUnknownOption(Schema.Struct({ kind: Schema.Literal("refundRequested"), amount: Schema.Number }))

function WalletPayment({ where, refundCents }: {
  readonly where: Where
  readonly refundCents?: number
}) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  const [topUpDollars, setTopUpDollars] = useState(String(minimumTopUp / 100))
  const [payment, setPayment] = useState<WalletAttempt>({ kind: "draft" })

  const isRefund = refundCents !== undefined
  const cents = refundCents ?? amountCents(topUpDollars)
  const validAmount = Number.isSafeInteger(cents) && (isRefund || (cents >= minimumTopUp && cents <= 99_999_999))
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
    if (!validAmount) return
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
      <DialogTrigger asChild><Button size="sm" variant={isRefund ? "ghost" : "primary"}>{isRefund ? "Request refund" : "Top up"}</Button></DialogTrigger>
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
              <Input id="topup-amount" inputMode="decimal" required value={topUpDollars} aria-invalid={!validAmount} aria-describedby="topup-range" readOnly={payment.kind === "passkey" || payment.kind === "enroll"} onChange={(event) => setTopUpDollars(event.target.value)} />
              <p id="topup-range" className="text-sm text-muted-foreground">Enter {usd(minimumTopUp)} to $999,999.99. Unused funds stay in your wallet.</p>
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

export function BillingScreen({ where }: { readonly where: Where }) {
  const role = where.orgFrame?.role
  const canView = may(role, "billing")
  const live = useFrame(where.runtime, canView ? meterOf(where.org) : undefined, "missing")
  if (role === undefined) return <EmptyState title="Loading billing…" />
  if (!canView) return <EmptyState title="Billing is only visible to Owners, Admins, and Billing members." />
  if (live.kind === "waiting") return <EmptyState title="Loading billing…" />
  if (live.kind === "failed" || live.value.made === false) return <EmptyState title="Wallet information is unavailable." />

  const meter = live.value
  const { spentCents, capCents, month, balanceCents: walletCents, cost } = meter
  const latestRefund = meter.refunds?.latest
  const capBadge = capAlertOf(spentCents, capCents)
  const active = walletActive(meter)
  const canTopUp = active && may(role, "topUp")
  const canCaps = active && !where.orgFrame?.suspended && may(role, "caps")

  return (
    <div key={where.org} className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">{month} usage</span>
              <strong className="text-3xl font-semibold tracking-tight tabular-nums">{usd(spentCents)}</strong>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={capBadge.variant} dot>{capBadge.label}</Badge>
              {canCaps ? <ChangeCap where={where} capCents={capCents} /> : null}
            </div>
          </div>
          <Progress value={spentCents} max={Math.max(1, capCents)} aria-label="Organization spend cap progress" />
          <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
            <span>Alerts at 50%, 80%, 100%</span>
            <span>{usd(spentCents)} of {usd(capCents)}</span>
          </div>
          {meter?.domainHoldCents ? <p className="text-xs text-muted-foreground">
            A pending domain order reserves another {usd(meter.domainHoldCents)} of the spending cap.
          </p> : null}
          <dl className="grid grid-cols-[1fr_auto] gap-2 text-sm tabular-nums">
            {cost === undefined ? null : (
              <>
                <dt>Provider cost</dt><dd className="text-right">{usd(cost.providerCents)}</dd>
                <dt>Markup</dt><dd className="text-right">{usd(cost.markupCents)}</dd>
                {cost.machineAdjustmentCents === 0 ? null : (
                  <>
                    <dt>{cost.machineAdjustmentCents < 0 ? "Covered by Slop" : "Machine and device markup with rounding"}</dt>
                    <dd className="text-right">{usd(cost.machineAdjustmentCents)}</dd>
                  </>
                )}
              </>
            )}
            {meter.cashSpentCents === undefined ? null : <><dt>Usage paid from wallet</dt><dd className="text-right">{usd(meter.cashSpentCents)}</dd></>}
          </dl>
        </Card>

        <Card className="gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">{meter.trialDaysLeft !== undefined ? `Trial · ${meter.trialDaysLeft}d left` : "Prepaid wallet"}</span>
              <strong className="text-3xl font-semibold tracking-tight tabular-nums" aria-label="Wallet balance">{walletCents === undefined ? "—" : usd(walletCents)}</strong>
            </div>
            {canTopUp ? (
              <WalletPayment where={where} />
            ) : null}
          </div>
          {meter?.domainHoldCents ? (
            <p role="status" className="text-sm text-muted-foreground">
              {usd(meter.domainHoldCents)} reserved for a domain order. Refunds resume when the order settles or the hold is released.
            </p>
          ) : canTopUp && walletCents !== undefined && walletCents > 0 ? (
            <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
              {meter.refunds === undefined ? (
                <p className="text-sm text-muted-foreground">Refund eligibility is unavailable.</p>
              ) : walletCents === meter.refunds.refundableCents ? (
                <WalletPayment where={where} refundCents={walletCents} />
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
            {meter.trialCreditCents === undefined ? null : <><dt>Trial credit remaining</dt><dd className="text-right">{usd(meter.trialCreditCents)}</dd></>}
            {meter.includedCents === undefined ? null : <><dt>Included usage remaining</dt><dd className="text-right">{usd(meter.includedCents)}</dd></>}
            {meter.planChargedCents === undefined ? null : <><dt>Plan charged{meter.paidFor === undefined ? "" : ` · ${meter.paidFor} ${meter.paidFor === 1 ? "builder" : "builders"}`}</dt><dd className="text-right">{usd(meter.planChargedCents)}</dd></>}
          </dl>
          {!active ? <p role="status">This wallet is inactive.</p> : meter.planDeclined ? <p role="status">Plan payment declined. Builds are paused.</p> : null}
          {canCaps ? <DealKey where={where} /> : null}
        </Card>
      </div>
      {meter.builders !== undefined && meter.builders > 0 && active ? (
        <Card className="gap-3">
          <CardTitle>Builder plan</CardTitle>
          <dl className="grid grid-cols-[1fr_auto] gap-2 text-sm tabular-nums">
            <dt>Builders on the team</dt><dd className="text-right">{meter.builders}</dd>
            {meter.paidFor === undefined ? null : <><dt>Seats paid for this term</dt><dd className="text-right">{meter.paidFor}</dd></>}
            {meter.billers ? <><dt>Free Billing members</dt><dd className="text-right">{meter.billers}</dd></> : null}
            <dt>Monthly price if all builders subscribe</dt><dd className="text-right">{usd(planFee(meter.builders))}</dd>
            <dt>Monthly credit if all builders subscribe</dt><dd className="text-right">{usd(includedPerBuilder * meter.builders)}</dd>
          </dl>
          <p className="text-sm text-muted-foreground">
            {meter.paidFor ? "An Owner or Billing member must approve the prorated price and credit for each new builder. Generation starts once payment clears." :
              "This is an estimate. Paid enrollment is not open yet. Adding members or topping up the wallet won’t start a subscription."}
          </p>
        </Card>
      ) : null}
      <UsageCard meter={meter} />
      <ProjectCapsAndInvoices projectCaps={meter.projectCaps} invoices={meter.invoices} />
    </div>
  )
}
