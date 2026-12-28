// spec/billing/index.md, "A domain order reserves the entire price from paid balance and settles or releases once"; spec/hosting/index.md, "Story: Use my own domain"; spec/approvals/index.md, "Story: Step up for anything risky"
import { Alert, Badge, Button, Card, CardTitle, Checkbox, Input, Label } from "@repo/ui"
import { budgetFor, BuyDomainInput, canQuoteDomain, canReserveDomain, type DomainOrderSchema, liveRegistrationLimitCents, liveRegistrationUsed, minimumTopUp, paidBalance, projectWallet, QuoteDomainInput, type QuoteUnavailableReason } from "@vc/billing"
import { type AskId, ids, type IdemKey } from "@vc/kit"
import { Option, Schema } from "effect"
import { type ReactNode, useState } from "react"
import { Link } from "../../Link.tsx"
import { projectBudget, quoteExpiredAt } from "../../frames.vibe"
import { useLive } from "../../live.ts"
import { points, usd } from "../../money.ts"
import { attempt } from "../../run.ts"
import { hasPasskey, registerPasskey, verifyStepUp } from "../../session.vibe"
import { may } from "../../shell/may.ts"
import { meterOf, useFrame, valueOf } from "../../shell/watches.ts"
import { to, type Where } from "../../shell/where.ts"
import { launchTool } from "../../transport.vibe"
import { releaseAsk, type ReleaseProject } from "./release.vibe"

type Order = typeof DomainOrderSchema.Type
type Purchase = typeof BuyDomainInput.Type
type Approval =
  | { readonly kind: "terms" | "submitted" | "uncertain" | "refused" }
  | { readonly kind: "enroll" | "passkey"; readonly ask: AskId }

const receipt = Schema.decodeUnknownOption(Schema.Struct({ orderId: BuyDomainInput.fields.orderId }))
const price = Schema.decodeUnknownOption(BuyDomainInput)
const lookup = Schema.decodeUnknownOption(QuoteDomainInput)
const unavailableReason = {
  extension_not_supported_via_api: "Cloudflare offers this extension only in its dashboard. Slop cannot register it.",
  extension_not_supported: "Cloudflare Registrar does not support this extension.",
  extension_disallows_registration: "The registry has paused new registrations for this extension.",
  domain_premium: "This is a premium name. Slop supports standard pricing only.",
  domain_unavailable: "This domain is unavailable for registration.",
  exceeds_limit: `This quote exceeds the ${usd(liveRegistrationLimitCents)} first-year limit.`,
  requires_longer_term: "This extension requires more than one year. Slop offers one-year registration only.",
  requires_contact_details: "The registry requires additional details that Slop cannot submit.",
  privacy_unavailable: "This extension cannot provide the required registration privacy.",
} satisfies Record<QuoteUnavailableReason, string>
const status = {
  requested: "Checking availability",
  unavailable: "Unavailable or no standard price",
  quoted: "Quote ready",
  reserved: "Wallet hold placed",
  checking: "Awaiting registrar confirmation. Funds remain reserved.",
  review: "Support review needed. Funds remain reserved.",
  released: "Registration failed. The wallet hold was released.",
  registered: "Domain registered. Set up DNS separately.",
} satisfies Record<Order["status"], string>

function receiptStatus(order: Order, hold: number) {
  if (order.status === "registered") {
    return order.expiresOn && order.registrationCents && order.approvedAt
      ? `${order.sandbox ? "Sandbox registration confirmed." : status.registered} Expires ${order.expiresOn}`
      : "Waiting for a complete registration receipt."
  }
  if (order.status !== "released" && hold !== (order.holdCredits ?? order.registrationCents)) return "Checking the wallet hold for this order."
  return status[order.status]
}

function Quote({ where, offer, blocked, onCancel, onRecheck }: {
  readonly where: Where
  readonly offer: Purchase
  readonly blocked?: ReactNode
  readonly onCancel: () => void
  readonly onRecheck: () => void
}) {
  const [idem] = useState(() => ids.make("IdemKey"))
  const [accepted, setAccepted] = useState(false)
  const [step, setStep] = useState<Approval>({ kind: "terms" })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const expired = useLive(where.runtime, `expiry/${idem}/${offer.expiresAt}`, () => quoteExpiredAt(offer.expiresAt))
  const waiting = step.kind === "submitted" || step.kind === "uncertain"
  const unavailable = expired.kind !== "waiting" ? "This quote expired. Check the price again." : blocked

  const submit = async (button: HTMLButtonElement) => {
    if (busy || !accepted || unavailable || waiting || Date.now() >= offer.expiresAt) return
    setBusy(true)
    setError(undefined)
    try {
      if (step.kind === "enroll") {
        const enrolled = await attempt(where.runtime, registerPasskey(where.viewer.id))
        if (enrolled.kind === "ok") setStep({ kind: "passkey", ask: step.ask })
        else setError("Could not add a passkey. Try again.")
        return
      }
      if (step.kind === "passkey") {
        const verified = await attempt(where.runtime, verifyStepUp({ ask: step.ask, person: where.viewer.id }))
        if (verified.kind === "failed") {
          setError("Passkey verification was not completed. Try again.")
          return
        }
        if (!button.isConnected || Date.now() >= offer.expiresAt) return
      }
      const approval = step.kind === "passkey" ? { kind: "approved" as const, ask: step.ask } : { kind: "inline" as const }
      const result = await attempt(where.runtime, launchTool(where.viewer.id, "billing_reserveDomain", offer, idem, approval))
      const reply = result.kind === "ok" ? result.value : undefined
      if (reply?.kind === "refused") {
        if (reply.why.kind === "NeedsBrowser") {
          const ask = releaseAsk(reply.why.url)
          const held = await attempt(where.runtime, hasPasskey(where.viewer.id))
          if (ask && held.kind === "ok") {
            setStep({ kind: held.value ? "passkey" : "enroll", ask })
            return
          }
        }
        setStep({ kind: "refused" })
        setError("Could not approve this order. Check the current price, wallet and spending caps.")
        return
      }
      const order = reply?.kind === "done" ? Option.getOrUndefined(receipt(reply.value)) : undefined
      setStep({ kind: order?.orderId === offer.orderId ? "submitted" : "uncertain" })
    } finally {
      setBusy(false)
    }
  }

  return <div className="grid gap-3 border-t border-border pt-3 text-sm">
    <h3 className="break-all font-mono font-medium">{offer.hostname}</h3>
    <p>Available at the time of this quote. The registrar checks again before registration.</p>
    <dl className="grid grid-cols-[1fr_auto] gap-2 tabular-nums">
      <dt>{offer.sandbox ? "Simulated first year" : "First year at cost from your paid wallet"}</dt><dd>{usd(offer.registrationCents)}</dd>
      {offer.holdCredits !== undefined ? <><dt>Reserved against spending caps</dt><dd>{points(offer.holdCredits)}</dd></> : null}
      <dt>Current renewal quote per year</dt><dd>{usd(offer.renewalCents)}</dd>
    </dl>
    {!offer.sandbox ? <p className="font-medium">Successful registrations are nonrefundable.</p> : null}
    <p>One year. No automatic renewal. Renewal requires separate approval. Hosting and DNS setup are separate. Quote expires {new Date(offer.expiresAt).toLocaleString()}.</p>
    {waiting ? <p role="status">{step.kind === "submitted" ? "Order submitted. Waiting for the wallet update." : "Order status unknown. Refresh the wallet to check for a hold before trying again."}</p>
      : unavailable ? <p role="status">{unavailable}</p>
      : <div className="flex items-start gap-2">
          <Checkbox id="registration-terms" checked={accepted} disabled={busy || step.kind !== "terms"} onCheckedChange={(value) => setAccepted(value === true)} />
          <div>
            <Label htmlFor="registration-terms">{offer.sandbox
              ? `I accept the registration terms and authorize a ${usd(offer.registrationCents)} wallet hold for this sandbox order.`
              : `I agree to all applicable Cloudflare registration terms passed through by Eliza Labs Inc, including section 1.3. I authorize a real ${usd(offer.registrationCents)} wallet hold and charge on registration of ${offer.hostname}.`}</Label>{" "}
            <a href="https://www.cloudflare.com/domain-registration-agreement/#:~:text=1.3%20Third-Party%20Licensing" target="_blank" rel="noopener noreferrer" className="underline">Cloudflare Domain Registration Agreement, section 1.3</a>
          </div>
        </div>}
    {error ? <Alert variant="destructive">{error}</Alert> : null}
    <div className="flex flex-wrap items-center gap-2">
      {!waiting && !unavailable && step.kind !== "refused" ? (
        <Button loading={busy} disabled={!accepted} onClick={(event) => void submit(event.currentTarget)}>
          {step.kind === "enroll" ? "Add a passkey" : step.kind !== "passkey" ? "Continue to approval"
            : offer.sandbox ? "Approve with passkey" : `Approve ${usd(offer.registrationCents)} purchase with passkey`}
        </Button>
      ) : null}
      {!waiting && (expired.kind !== "waiting" || step.kind === "refused") ? <Button disabled={busy} onClick={onRecheck}>Check price again</Button> : null}
      {waiting ? <Button variant="outline" onClick={() => window.location.reload()}>Refresh order status</Button>
        : <Button variant="outline" disabled={busy} onClick={onCancel}>Change search</Button>}
    </div>
  </div>
}

export function DomainRegistration({ where, project }: { readonly where: Where; readonly project: ReleaseProject }) {
  const role = where.orgFrame?.role
  const eligible = may(role, "topUp") && ids.parse("OrgId", project.org) && ids.parse("ProjectId", project.project)
  const meter = valueOf(useFrame(where.runtime, eligible ? meterOf(project.org) : undefined, "missing"))
  const registration = meter?.registration
  const [draft, setDraft] = useState("")
  const [requested, setRequested] = useState<{ id: IdemKey; hostname: string; mode: "sandbox" | "live" }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  if (!registration || !eligible || !role) return null
  const { wallet, mode } = registration
  const scoped = projectWallet(wallet, projectBudget(meter, project.project))
  const orders = registration.orders.filter((order) => order.org === project.org)
  const searchOrder = requested?.mode === mode ? requested : undefined
  const current = orders.find((order) => order.project === project.project && order.orderId === searchOrder?.id &&
    order.hostname === searchOrder.hostname && order.sandbox === (mode === "sandbox"))
  const ongoing = orders.filter((order) => order.project === project.project && order.status !== "requested" && order.status !== "quoted" && order.status !== "unavailable")
  if (mode === "disabled" && !ongoing.length) return null
  const hostname = draft.trim().toLowerCase()
  const pilotUsed = mode === "live" && liveRegistrationUsed(orders)
  const alreadyRegistered = mode === "sandbox" && orders.some((order) => order.sandbox && order.hostname === hostname && order.status === "registered")
  const holdPending = orders.find((order) => order.status === "reserved" || order.status === "checking" || order.status === "review")
  const awaitingPrice = searchOrder && (!current || current.status === "requested")
  const offer = !alreadyRegistered && current?.status === "quoted" ? Option.getOrUndefined(price({ ...current, acceptedTerms: true })) : undefined
  const blocked = !offer ? undefined
    : !offer.sandbox && offer.registrationCents > liveRegistrationLimitCents ? unavailableReason.exceeds_limit
    : !meter.refunds || !Number.isSafeInteger(meter.refunds.refundableCents) || meter.refunds.refundableCents < 0 ||
        current?.backedCredits !== paidBalance(wallet) || !offer.holdCredits
      ? "The wallet balance needs review. Contact support to verify the original Stripe payments before adding funds."
    : offer.holdCredits > budgetFor(scoped, true) ? "The price must fit the available organization and project spending caps."
    : offer.registrationCents > meter.refunds.refundableCents || !canReserveDomain(scoped, offer.holdCredits, role) ? <>
        Add domain funds in Billing. Registration uses refundable cash. Add at least {usd(Math.max(minimumTopUp, offer.registrationCents - meter.refunds.refundableCents))}.{" "}
        <Link className="underline" target="_blank" rel="noopener noreferrer" to={to.orgPlace(project.org, "billing")}>Open billing in a new tab</Link>
      </>
    : undefined
  const query = lookup({ ...project, hostname })
  const disabled = busy || alreadyRegistered || awaitingPrice || Option.isNone(query)
  const search = async () => {
    if (disabled || mode === "disabled" || Option.isNone(query)) return
    setRequested(undefined)
    setBusy(true)
    setError(undefined)
    const result = await attempt(where.runtime, launchTool(where.viewer.id, "billing_quoteDomain", query.value))
    const record = result.kind === "ok" && result.value.kind === "done" ? Option.getOrUndefined(receipt(result.value.value)) : undefined
    const id = record && ids.parse("IdemKey", record.orderId)
    if (id) setRequested({ id, hostname: query.value.hostname, mode })
    else setError("Could not check this domain. Try again.")
    setBusy(false)
  }

  return <Card className="grid gap-3 p-4" aria-label="Domain registration">
    <div className="flex flex-wrap items-center gap-2">
      <CardTitle>Register a domain</CardTitle>
      {mode !== "disabled" ? <Badge variant="warning">{mode === "live" ? "Live purchase" : "Sandbox"}</Badge> : null}
    </div>
    {role === "Billing" ? <p className="break-all text-sm text-muted-foreground">Project <span className="font-mono">{project.project}</span></p> : null}
    {mode !== "disabled" ? <p className="text-sm text-muted-foreground">{mode === "sandbox"
      ? "Cloudflare simulates registration with a fictitious contact. Try a .com or .net name. The sandbox supports fewer extensions than live checkout."
      : `This pilot charges your paid wallet for one domain per organization, up to ${usd(liveRegistrationLimitCents)} for the first year. Eliza Labs Inc holds the registration and licenses the domain to you.`}</p> : null}
    {wallet.domainHold > 0 ? <p role="status">{holdPending?.registrationCents ? usd(holdPending.registrationCents) + " reserved" : "Funds reserved"} in the organization wallet.</p>
      : holdPending ? <p role="status">Waiting for this order to settle before starting another.</p>
      : mode === "disabled" ? <p>New registrations are unavailable.</p>
      : pilotUsed ? <p role="status">This organization has used its one live registration.</p>
      : !canQuoteDomain(wallet, role) ? <p>Activate the wallet to check prices.</p>
      : offer && searchOrder ? <Quote key={JSON.stringify([offer, !!blocked])} where={where} offer={offer} blocked={blocked} onCancel={() => setRequested(undefined)} onRecheck={() => void search()} />
      : <form className="grid gap-2" onSubmit={(event) => { event.preventDefault(); void search() }}>
          <Label htmlFor="domain-search">Find a domain</Label>
          <p className="text-sm text-muted-foreground">Enter the complete name, including its extension. Cloudflare checks availability and whether Slop can register it.</p>
          <div className="flex flex-wrap gap-2">
            <Input id="domain-search" className="min-w-44 flex-1 font-mono" placeholder={mode === "sandbox" ? "example.com" : "example.app"} disabled={busy} value={draft} onChange={(event) => { setDraft(event.target.value); setRequested(undefined); setError(undefined) }} />
            <Button type="submit" variant="outline" disabled={disabled} loading={busy}>Check price</Button>
            {awaitingPrice ? <Button type="button" variant="ghost" onClick={() => setRequested(undefined)}>Change search</Button> : null}
          </div>
          {draft && Option.isNone(query) ? <p>Use a domain name without a protocol, path or spaces.</p> : null}
          {alreadyRegistered ? <p role="status">This organization already registered that name in the sandbox.</p> : null}
          {error ? <Alert variant="destructive">{error}</Alert> : null}
          {searchOrder && !current ? <p role="status">Waiting for the registrar.</p> : null}
          {current?.status === "requested" ? <p role="status">{status.requested}</p> : null}
          {current?.status === "unavailable" ? <p role="status">{current.sandbox && current.reason === "extension_not_supported_via_api"
            ? "This extension is unavailable in the sandbox. Check live availability separately."
            : current.reason ? unavailableReason[current.reason] : status.unavailable}</p> : null}
          {current?.status === "quoted" && !offer && !alreadyRegistered ? <p role="status">Incomplete quote. Check the price again.</p> : null}
        </form>}
    {ongoing.map((order) => <div key={order.orderId} className="grid gap-1 border-t border-border pt-3 text-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <strong className="break-all font-mono">{order.hostname}</strong>
        <Badge variant="warning">{order.sandbox ? "Sandbox" : "Live purchase"}</Badge>
        {order.registrationCents ? <span>{usd(order.registrationCents)}</span> : null}
      </div>
      <p role="status">{receiptStatus(order, wallet.domainHold)}</p>
      <span className="break-all text-xs text-muted-foreground">Order {order.orderId}</span>
    </div>)}
  </Card>
}
