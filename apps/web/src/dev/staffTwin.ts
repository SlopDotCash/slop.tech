// spec/web/index.md, "Story: Look after slop.tech as staff"; spec/identity/index.md, "Story: Answer a support question"; spec/identity/index.md, "Story: Suspend an account"; spec/models/index.md, "Story: Read a call's record"; spec/billing/index.md, "Story: Watch each person's margin"; spec/review/index.md, "Story: Take down what breaks the rules"
import { ids } from "@vc/kit"
import { type Account, marginOf } from "../../gen/billing.ts"
import { isPaid, priceOf } from "../../gen/billing__prices.ts"
import type { Size } from "../../gen/models__sizes.ts"
import { type AccountKept, frameEvent, isRecord, json, pageOf, type Person, text, type TwinClock } from "./accountTwin.ts"
import type { AppKept } from "./appTwin.ts"
import type { Done } from "./designTwin.vibe"
import type { ShareKept } from "./shareTwin.ts"

export interface StaffKept {
  reserved: Array<string>
}

interface Kept extends AccountKept, AppKept, ShareKept, StaffKept {}

interface Place {
  readonly org: string
  readonly project: string
}

interface Twins {
  readonly accountOf: (id: string) => Account
  readonly viewOf: (a: Account) => unknown
  readonly billingFrame: (sub: string, who: Person) => string | undefined
  readonly identitySub: (who: Person) => string
  readonly orgFrame: (who: Person) => string
  readonly projectTool: (tool: string, input: Record<string, unknown>, owner: Person, at: Place) => Done | undefined
  readonly takeDown: (project: string, part: "ThePreview" | "ThePublished", why: string) => boolean
  readonly reinstate: (project: string, part: "ThePreview" | "ThePublished") => boolean
}

const staffLists = /^\/api\/v1\/(lists\/(orphans|margins|cells|orgs|calls|reports|failures)$|calls\/)/

const centsPerCall: Readonly<Record<Size, number>> = { Tiny: 1, Small: 4, Medium: 15, Large: 60 }

const namesSub = "platform/hosting__names/"

const label = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/

export function makeStaffTwin(kept: Kept, { now, next, save, tell }: TwinClock, staff: ReadonlyArray<string>, twins: Twins) {
  const isStaff = (who: Person) => staff.includes(who.email)
  const supporting = (who: Person, headers: Headers, path: string) => isStaff(who) && (headers.get("x-vibecloud-support") === "1" || staffLists.test(path))
  const people = () => [...kept.people, ...(kept.person !== undefined && !kept.people.some((p) => p.id === kept.person?.id) ? [kept.person] : [])]
  const ownerOf = (org: string) => people().find((p) => p.org === org)

  const readBy = (who: Person, org: string, reason: string) => {
    const owner = ownerOf(org)
    if (owner === undefined) return
    kept.record[owner.id] = [...(kept.record[owner.id] ?? []), { entry: ids.make("IdemKey"), area: "Staff", who: `staff:${who.id}`, what: "read", about: `slop.tech support read models in ${org}: ${reason}`, at: now() }]
    save()
    tell(`list:${org}:record`, `event: list_invalidated\ndata: ${JSON.stringify({ kind: "record", updatedAt: now() })}\n\n`)
  }

  const reasonOf = (url: URL) => {
    const reason = (url.searchParams.get("reason") ?? "").trim()
    return reason === "" || reason.length > 500 ? undefined : reason
  }

  const marginRows = () =>
    Object.entries(kept.accounts).map(([person, a]) => {
      const revenue = isPaid(a.plan) ? priceOf(a.plan) : 0
      const cost = kept.calls.filter((c) => c.whose === person).reduce((sum, c) => sum + centsPerCall[c.size], 0)
      return { person, period: a.period, plan: a.plan, startsAt: a.periodStarts, endsAt: a.periodEnds, revenueCents: revenue, costCents: cost, marginCents: marginOf({ revenue, cost }) }
    }).toSorted((x, y) => x.marginCents - y.marginCents)

  const lists = (url: URL, who: Person, headers: Headers): Response | undefined => {
    const path = url.pathname
    if (!staffLists.test(path)) return undefined
    if (!supporting(who, headers, path)) return json({ error: "only staff read these" }, 403)
    const org = url.searchParams.get("org") ?? ""
    const project = url.searchParams.get("project") ?? ""
    const { limit, offset } = pageOf(url)
    const page = <A>(kind: string, rows: ReadonlyArray<A>) => json({ kind, items: rows.slice(offset, offset + limit), limit, offset })
    if (path === "/api/v1/lists/margins") {
      const person = url.searchParams.get("person") ?? ""
      return page("margins", marginRows().filter((row) => person === "" || row.person === person))
    }
    if (path === "/api/v1/lists/failures") return page("failures", kept.failures.filter((row) => org === "" || row.org === org).toSorted((a, b) => b.at - a.at))
    if (path === "/api/v1/lists/reports") return page("reports", kept.reports.filter((row) => org === "" || row.org === org).toSorted((a, b) => b.at - a.at))
    const reason = reasonOf(url)
    if (reason === undefined) return json({ error: "name the reason for reading these records (reason, up to 500 characters)" }, 400)
    if (path === "/api/v1/lists/calls") {
      const trace = url.searchParams.get("trace") ?? ""
      const rows = kept.calls.filter((c) => (org === "" || c.org === org) && (project === "" || c.project === project) && (trace === "" || c.trace === trace)).toSorted((a, b) => b.openedAt - a.openedAt)
      for (const each of new Set(rows.map((c) => c.org))) readBy(who, each, reason)
      return page("calls", rows.map(({ asked: _asked, answered: _answered, ...row }) => row))
    }
    const call = decodeURIComponent(path.slice("/api/v1/calls/".length))
    const found = kept.calls.find((c) => c.call === call && (org === "" || c.org === org) && (project === "" || c.project === project))
    if (found === undefined) return json({ error: `no call ${call}` }, 404)
    readBy(who, found.org, reason)
    return json({ call, org: found.org, project: found.project, state: {}, attempts: found.data.attempts, attempt: found.data.attempts, record: { asked: found.asked, answered: found.answered }, whole: null })
  }

  const namesFrame = () => frameEvent(next(), { claims: Object.entries(kept.names).map(([project, name]) => ({ name, project })), reserved: kept.reserved })

  const personOf = (input: Record<string, unknown>) => people().find((p) => p.id === text(input.person))

  const accountOn = (person: Person, suspended: boolean) => {
    kept.suspended[person.id] = suspended
    save()
    tell(twins.identitySub(person), twins.orgFrame(person))
    return { value: { suspended }, seq: next() }
  }

  const named = (name: string, reserve: boolean) => {
    const held = Object.values(kept.names).includes(name)
    if (reserve ? !label.test(name) || held || kept.reserved.includes(name) : !kept.reserved.includes(name)) return undefined
    kept.reserved = reserve ? [...kept.reserved, name] : kept.reserved.filter((each) => each !== name)
    save()
    tell(namesSub, namesFrame())
    return { value: { reserved: kept.reserved }, seq: next() }
  }

  const projectAt = (input: Record<string, unknown>) => kept.projects.find((p) => p.org === text(input.org) && p.project === text(input.project))

  const part = (value: unknown) => (value === "ThePublished" ? "ThePublished" : "ThePreview")

  const perform = (tool: string, input: Record<string, unknown>): Done | undefined => {
    if (tool === "billing_readAccount") {
      const person = personOf(input)
      return person === undefined ? undefined : { value: twins.viewOf(twins.accountOf(person.id)), seq: 0 }
    }
    if (tool === "identity_suspend" || tool === "identity_reinstate") {
      const person = personOf(input)
      const suspended = kept.suspended[person?.id ?? ""] === true
      return person === undefined || suspended === (tool === "identity_suspend") ? undefined : accountOn(person, !suspended)
    }
    if (tool === "hosting_reserveName" || tool === "hosting_unreserveName") return named(text(input.name).trim().toLowerCase(), tool === "hosting_reserveName")
    const at = projectAt(input)
    const owner = at === undefined ? undefined : ownerOf(at.org)
    if (at === undefined || owner === undefined) return undefined
    if (tool === "hosting_takeDown") return text(input.why).trim() !== "" && twins.takeDown(at.project, part(input.part), text(input.why).trim()) ? { value: null, seq: next() } : undefined
    if (tool === "hosting_reinstate") return twins.reinstate(at.project, part(input.part)) ? { value: null, seq: next() } : undefined
    if (tool === "builds_readBuild" || tool === "hosting_readHosting" || tool === "review_readSharing" || tool === "review_takeDown" || tool === "review_putBack") return twins.projectTool(tool, input, owner, at)
    return undefined
  }

  const tool = (name: string, body: unknown, who: Person, headers: Headers): Response | undefined => {
    if (!supporting(who, headers, "")) return undefined
    const done = perform(name, isRecord(body) ? body : {})
    return json(done === undefined ? { kind: "refused", why: { kind: "Rejected", event: name } } : { kind: "done", ...done })
  }

  const watched = (sub: string, who: Person, headers: Headers): string | undefined => {
    if (!supporting(who, headers, "")) return undefined
    if (sub === namesSub) return namesFrame()
    const person = people().find((p) => sub === twins.identitySub(p))
    if (person !== undefined) return twins.orgFrame(person)
    const payer = people().find((p) => twins.billingFrame(sub, p) !== undefined)
    return payer === undefined ? undefined : twins.billingFrame(sub, payer)
  }

  return { isStaff, supporting, lists, tool, watched }
}
