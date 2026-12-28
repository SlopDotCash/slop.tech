// spec/billing/index.md, "Story: Never be surprised by a bill"; spec/billing/index.md, "A domain order reserves the entire price from paid balance and settles or releases once"
import { Badge, Button, CopyButton, Dialog, DialogContent, DialogTitle, DialogTrigger } from "@repo/ui"
import type { DomainOrderSchema } from "@vc/billing"
import type { MeterFrame } from "../../frames.vibe"
import { usd } from "../../money.ts"
import { may } from "../../shell/may.ts"
import type { Where } from "../../shell/where.ts"

type Order = typeof DomainOrderSchema.Type

function receiptStatus(order: Order, hold: number) {
  if (order.status === "registered") {
    return order.expiresOn && order.registrationCents && order.approvedAt
      ? `${order.sandbox ? "Sandbox registration confirmed." : "Domain registered. Set up DNS separately."} Expires ${order.expiresOn}`
      : "Waiting for a complete registration receipt."
  }
  if (order.status === "released") return "Registration failed. The wallet hold was released."
  if (hold !== (order.holdCredits ?? order.registrationCents)) return "Checking the wallet hold for this order."
  if (order.status === "reserved") return "Wallet hold placed"
  if (order.status === "checking") return "Awaiting registrar confirmation. Funds remain reserved."
  if (order.status === "review") return "Support review needed. Funds remain reserved."
  return "Waiting for a complete registration receipt."
}

export function DomainReceipt({ order, hold }: { readonly order: Order; readonly hold: number }) {
  return (
    <div className="grid gap-1 text-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <strong className="break-all font-mono">{order.hostname}</strong>
        <Badge variant="warning">{order.sandbox ? "Sandbox" : "Live purchase"}</Badge>
        {order.registrationCents ? <span>{usd(order.registrationCents)}</span> : null}
      </div>
      <p role="status">{receiptStatus(order, hold)}</p>
      <div className="flex items-center gap-1">
        <span className="break-all text-xs text-muted-foreground">Order {order.orderId}</span>
        <CopyButton value={order.orderId} label="Copy domain order ID" />
      </div>
    </div>
  )
}

export function DomainHold({ where, meter }: { readonly where: Where; readonly meter: MeterFrame }) {
  const role = where.orgFrame?.role
  const hold = meter.domainHoldCents
  if (!hold || !may(role, "topUp")) return null
  const pending = meter.registration?.orders.filter((order) => order.org === where.org &&
    (order.status === "reserved" || order.status === "checking" || order.status === "review"))
  const order = pending?.length === 1 ? pending[0] : undefined
  if (!order || (order.holdCredits ?? order.registrationCents) !== hold) return null
  if (meter.projectBudgets?.some((row) => row.project && row.held > 0 && (row.project !== order.project || row.held !== hold))) return null
  const name = may(role, "build") ? where.projects?.find((row) => row.id === order.project)?.name : undefined
  return (
    <Dialog key={order.orderId}>
      <DialogTrigger asChild><Button className="self-start" size="sm" variant="outline">View domain order</Button></DialogTrigger>
      <DialogContent>
        <DialogTitle>Pending domain order</DialogTitle>
        <p className="break-all text-sm">Project {name ?? order.project}</p>
        <DomainReceipt order={order} hold={hold} />
      </DialogContent>
    </Dialog>
  )
}
