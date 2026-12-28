// spec/web/index.md, "Story: Give the app a domain"; spec/hosting/domains.md, "Story: Use a domain I own"; spec/hosting/domains.md, "Story: Buy a domain"; spec/billing/index.md, "Story: Pay for a domain"
import { ids } from "@vc/kit"
import { type Account, canOpenOrder, canOrderOpened, canOrderPaid, openOrder, orderAt, orderOpened, orderPaid } from "../../gen/billing.ts"
import * as Domains from "../../gen/hosting__domains.ts"
import { frameEvent, type Person, text, type TwinClock } from "./accountTwin.ts"
import { projectSub, type Role } from "./shareTwin.ts"

export interface DomainKept {
  domains: Record<string, Domains.Domain>
  accounts: Record<string, Account>
}

interface Where {
  readonly org: string
  readonly project: string
}

interface Billing {
  readonly accountOf: (id: string) => Account
  readonly setAccount: (id: string, a: Account) => void
}

const domainTarget = "origin.slop.tech"
const year = 365 * 24 * 60 * 60 * 1000
const label = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/

export const domainTools = new Set(["hosting_readDomain", "hosting_connectDomain", "hosting_disconnectDomain", "hosting_searchDomains", "hosting_buyDomain", "hosting_useDomain", "hosting_setRenewal", "hosting_renewAgain", "hosting_moveOutDomain"])

const wholeDomainOf = (host: string) => {
  const labels = host.split(".")
  return labels.length >= 2 && labels.every((each) => label.test(each)) ? labels.slice(-2).join(".") : undefined
}

const namesAsked = (asked: string) => {
  const host = asked.trim().toLowerCase()
  return wholeDomainOf(host) === host ? { host: `www.${host}`, bare: host } : { host, bare: "" }
}

const recordFor = (host: string, token: string) => {
  const whole = wholeDomainOf(host)
  return whole === undefined || whole === host ? undefined : { type: "CNAME" as const, name: host.slice(0, -whole.length - 1), value: `${token}.${domainTarget}` }
}

export const freshDomainToken = () => ids.make("IdemKey").slice(-16).toLowerCase()

const forwarding = (d: Domains.Domain) => (d.purchase !== "NotBought" || d.bare === "" ? {} : { forward: { from: d.bare, to: d.host, how: Domains.forwardTheWholeName } })

const priceOf = (name: string) => (name.endsWith(".com") ? 1200 : 2400)
const renewalPriceOf = (name: string) => name.endsWith(".com") ? 1450 : 0

export function makeDomainTwin(kept: DomainKept, { now, next, save, tell }: TwinClock, billing: Billing) {
  const appKey = (at: Where) => `${at.org}/${at.project}`
  const domainAt = (host: string) => kept.domains[host] ?? Domains.initial
  const heldBy = (app: string) => Object.values(kept.domains).filter((d) => d.app === app)
  const shownOf = (app: string) => {
    const held = heldBy(app)
    return held.find((d) => d.standing !== "Disconnecting") ?? held[0] ?? Domains.initial
  }
  const another = (app: string, host: string) => (heldBy(app).some((d) => d.host !== host && d.standing !== "NoDomain") ? Domains.oneAtATime : "")

  const told = (app: string) => {
    const [org = "", project = ""] = app.split("/")
    if (project !== "") tell(projectSub({ org, project }, "hosting", ""), frameEvent(next()))
  }

  const stepped = (host: string, event: Domains.Event, by: Domains.Sender): boolean => {
    const before = domainAt(host)
    if (!Domains.enabled(before, event, by)) return false
    const after = Domains.step(before, event, by)
    kept.domains[host] = after
    save()
    told(before.app)
    if (after.app !== before.app) told(after.app)
    return true
  }

  const later = (job: () => void) => {
    void Promise.resolve().then(job)
  }

  const ordered = (who: Person, host: string, at: Where) => {
    const d = domainAt(host)
    stepped(host, { type: "priced" }, "Platform")
    const back = `/p/${encodeURIComponent(at.project)}/app/domain`
    const a = billing.accountOf(who.id)
    if (!canOpenOrder(a, d.order, d.host, d.bare, back, d.price, false, "Hosting")) return
    const opened = openOrder(a, d.order, d.host, d.bare, back, d.price, false, "Hosting")
    billing.setAccount(who.id, opened)
    if (orderAt(opened, d.order).stage !== "Opening") {
      stepped(host, { type: "unpaid", order: d.order, opened: false }, "Billing")
      return
    }
    const session = `cs_${ids.make("IdemKey").slice(-12)}`
    const url = `http://slop.localhost/__stripe/checkout/${session}`
    if (canOrderOpened(opened, d.order, session, url, "Platform")) billing.setAccount(who.id, orderOpened(opened, d.order, session, url, "Platform"))
  }

  const offersFor = (query: string) => {
    const asked = query.trim().toLowerCase().replace(/^www\./, "")
    if (asked === "") return []
    const names = asked.includes(".") ? [asked] : [`${asked}.com`, `${asked}.shop`, `${asked}.store`]
    return names.flatMap((name) => {
      const whole = wholeDomainOf(name)
      const d = domainAt(`www.${name}`)
      return whole === name && d.standing === "NoDomain" && d.purchase === "NotBought" ? [{ name, price: priceOf(name), renewalPrice: renewalPriceOf(name), available: true }] : []
    })
  }

  const answered = (tool: string, input: Record<string, unknown>, who: Person, at: Where, by: Role): unknown => {
    const app = appKey(at)
    if (tool === "hosting_readDomain") {
      const domain = shownOf(app)
      const record = domain.purchase === "NotBought" && domain.token !== "" ? recordFor(domain.host, domain.token) : undefined
      const mine = Object.values(kept.domains).filter((d) => d.owner === who.id && d.standing === "NoDomain" && Domains.owned(d))
      if (input.renewalFor !== undefined) {
        const target = [domain, ...mine].find((item) => item.host === input.renewalFor)
        if (!target || !Domains.canSetRenews(target, !target.renews, who.id, by)) return undefined
        return { host: target.host, renewalPrice: renewalPriceOf(target.bare) }
      }
      return {
        domain,
        whatToDo: Domains.whatToDo(domain),
        ...(record === undefined ? {} : { record }),
        ...forwarding(domain),
        notBought: [],
        mayMoveOut: Domains.mayMoveOut(domain, who.id),
        kept: mine,
      }
    }
    if (tool === "hosting_searchDomains") return { offers: offersFor(text(input.query)), whatToDo: "" }
    const named = tool === "hosting_buyDomain" ? namesAsked(text(input.name)) : namesAsked(text(input.host))
    const { host, bare } = named
    const d = domainAt(host)
    if (tool === "hosting_connectDomain") {
      const token = d.standing === "NoDomain" ? freshDomainToken() : d.token
      const record = recordFor(host, token)
      if (record === undefined) return { connected: false, whatToDo: Domains.needsADomain }
      if (d.standing === "Disconnecting") return { connected: false, whatToDo: Domains.stillDisconnecting }
      if (d.standing === "NoDomain" && Domains.owned(d) && d.owner === who.id) return { connected: false, whatToDo: Domains.useItHere }
      if (Domains.heldElsewhere(d, app) || d.purchase !== "NotBought") return { connected: false, whatToDo: Domains.inUseElsewhere }
      if (another(app, host) !== "") return { connected: false, whatToDo: another(app, host) }
      if (d.standing === "NoDomain" && !stepped(host, { type: "connect", host, bare, app, token }, by)) return undefined
      return { connected: true, whatToDo: "", host, record, ...forwarding({ ...d, host, bare }) }
    }
    if (tool === "hosting_buyDomain") {
      if (bare === "") return undefined
      if (d.standing === "NoDomain" && Domains.owned(d) && d.owner === who.id) return { bought: false, whatToDo: Domains.useItHere }
      if (d.standing !== "NoDomain" || d.purchase !== "NotBought") return { bought: false, whatToDo: Domains.inUseElsewhere }
      if (another(app, host) !== "") return { bought: false, whatToDo: another(app, host) }
      const order = `ord_${ids.make("IdemKey").slice(-12)}`
      const price = typeof input.price === "number" ? input.price : 0
      if (!stepped(host, { type: "buy", host, bare, app, person: who.id, order, price }, by)) return undefined
      later(() => ordered(who, host, at))
      return { bought: true, whatToDo: "", host, order }
    }
    if (tool === "hosting_disconnectDomain") {
      if (!stepped(host, { type: "disconnect", app }, by)) return undefined
      later(() => stepped(host, { type: "letGo" }, "Platform"))
      return domainAt(host)
    }
    if (tool === "hosting_useDomain") {
      if (another(app, host) !== "") return { used: false, whatToDo: another(app, host) }
      return stepped(host, { type: "use", app, person: who.id }, by) ? { used: true, whatToDo: "" } : undefined
    }
    if (tool === "hosting_setRenewal") return typeof input.on === "boolean" && stepped(host, { type: "setRenews", on: input.on, person: who.id }, by) ? domainAt(host) : undefined
    if (tool === "hosting_renewAgain") return stepped(host, { type: "renewAgain", order: `ord_${ids.make("IdemKey").slice(-12)}`, person: who.id }, by) ? domainAt(host) : undefined
    if (tool === "hosting_moveOutDomain") return Domains.mayMoveOut(d, who.id) ? { host, name: d.bare, code: `MOVE-${ids.make("IdemKey").slice(-8)}`, whatToDo: "" } : { host, name: d.bare, code: "", whatToDo: "Only the person who bought this domain can move it out." }
    return undefined
  }

  const domainTool = (tool: string, input: Record<string, unknown>, who: Person, at: Where, role: Role) => {
    const value = answered(tool, input, who, at, role)
    return value === undefined ? undefined : { value, seq: next() }
  }

  const stripe = (url: string): string | undefined => {
    for (const [id, a] of Object.entries(kept.accounts)) {
      const order = a.orders.find((o) => o.checkout === url)
      if (order === undefined) continue
      const eventId = `evt_${ids.make("IdemKey").slice(-12)}`
      const payment = `pi_${eventId.slice(-12)}`
      const made = now()
      if (canOrderPaid(a, eventId, order.id, payment, made, "Stripe")) billing.setAccount(id, orderPaid(a, eventId, order.id, payment, made, "Stripe"))
      const host = Object.keys(kept.domains).find((each) => kept.domains[each]?.order === order.id)
      if (host !== undefined && stepped(host, { type: "paid", order: order.id, registrant: Domains.noRegistrant }, "Billing")) stepped(host, { type: "registered", expires: now() + year }, "Platform")
      return order.back
    }
    return undefined
  }

  const domainSeen = (project: string) => {
    const app = Object.values(kept.domains).find((d) => d.app.endsWith(`/${project}`))?.app
    const shown = app === undefined ? undefined : shownOf(app)
    return shown !== undefined && stepped(shown.host, { type: "seeRecord", token: shown.token }, "Platform")
  }

  return { domainTool, stripe, domainSeen }
}
