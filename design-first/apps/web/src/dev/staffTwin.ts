// spec/web/index.md, "Story: Look after slop.tech as staff"; spec/identity/index.md, "Story: Answer a support question"; spec/identity/index.md, "Story: Suspend an account"; spec/models/index.md, "Story: Read a call's record"; spec/billing/index.md, "Story: Watch each person's margin"; spec/review/index.md, "Story: Take down what breaks the rules"
import { ids } from "@vc/kit"
import { type Account, marginOf } from "../../gen/billing.ts"
import { isPaid, priceOf } from "../../gen/billing__prices.ts"
import { type AccountKept, frameEvent, isRecord, json, pageOf, type Person, text, type TwinClock } from "./accountTwin.ts"
import type { AppKept } from "./appTwin.ts"
import type { Done } from "./designTwin.vibe"
import type { DomainKept } from "./domainTwin.ts"
import type { ShareKept } from "./shareTwin.ts"

export interface Opening {
  readonly id: string
  readonly person: string
  readonly org: string
  readonly seen: string
  readonly why: string
  readonly at: number
}

export interface StaffKept {
  reserved: Array<string>
  openings: Array<Opening>
}

interface Kept extends AccountKept, AppKept, ShareKept, StaffKept, DomainKept {}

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

const staffLists = /^\/api\/v1\/(lists\/(margins|calls|reports|failures|builds|find|plans|rooms|activity)$|calls\/|support\/)/


const namesSub = "platform/hosting__names/"

const openingLasts = 12 * 60 * 60 * 1000

const seens = new Set(["Account", "Project", "Record"])

export function makeStaffTwin(kept: Kept, { now, next, save, tell }: TwinClock, staff: ReadonlyArray<string>, twins: Twins) {
  const isStaff = (who: Person) => staff.includes(who.email)
  const supporting = (who: Person, headers: Headers, path: string) => isStaff(who) && (headers.get("x-slop-support") === "1" || staffLists.test(path))
  const people = () => [...kept.people, ...(kept.person !== undefined && !kept.people.some((p) => p.id === kept.person?.id) ? [kept.person] : [])]
  const ownerOf = (org: string) => people().find((p) => p.org === org)

  const opened = (who: Person, headers: Headers, org: string, record = false) => {
    const id = headers.get("x-slop-opening") ?? ""
    const found = kept.openings.find((each) => each.id === id)
    return found !== undefined && found.person === who.id && found.org === org && now() - found.at < openingLasts && (!record || found.seen === "Record")
  }

  const open = (who: Person, body: unknown): Response => {
    const asked = isRecord(body) ? body : {}
    const org = text(asked.org)
    const seen = text(asked.seen)
    const why = text(asked.why).trim()
    if (ids.parse("OrgId", org) === undefined || !seens.has(seen) || why === "" || why.length > 500) return json({ error: "name the space (org), what is opened (seen: Account, Project or Record) and why, in at most 500 characters" }, 400)
    const id = ids.make("IdemKey")
    const at = now()
    kept.openings = [...kept.openings, { id, person: who.id, org, seen, why, at }]
    const owner = ownerOf(org)
    if (owner !== undefined) kept.record[owner.id] = [...(kept.record[owner.id] ?? []), { entry: id, area: "Staff", who: `staff:${who.id}`, what: `opened${seen}`, about: why, at }]
    save()
    tell(`list:${org}:record`, `event: list_invalidated\ndata: ${JSON.stringify({ kind: "record", updatedAt: at })}\n\n`)
    return json({ opening: id })
  }

  const posted = (path: string, body: unknown, who: Person, headers: Headers): Response | undefined => {
    if (path !== "/api/v1/support/openings") return undefined
    return supporting(who, headers, path) ? open(who, body) : json({ error: "only staff open the support view" }, 403)
  }

  const marginRows = () =>
    Object.entries(kept.accounts).map(([person, a]) => {
      const revenue = isPaid(a.plan) ? priceOf(a.plan) : 0
      const cost = Math.ceil(a.usages.reduce((sum, usage) => sum + usage.buyerMicro, 0) / 10000)
      const named = people().find((p) => p.id === person)
      return { person, name: named?.name ?? "", email: named?.email ?? "", period: a.period, plan: a.plan, startsAt: a.periodStarts, endsAt: a.periodEnds, revenueCents: revenue, costCents: cost, marginCents: marginOf({ revenue, cost }) }
    }).toSorted((x, y) => x.marginCents - y.marginCents)

  const planRows = () => {
    const rows = marginRows()
    return [...new Set(rows.map((row) => row.plan))].map((plan) => rows.filter((row) => row.plan === plan)).map((rows) => {
      const plan = rows[0]?.plan ?? ""
      const revenue = rows.reduce((sum, row) => sum + row.revenueCents, 0)
      const cost = rows.reduce((sum, row) => sum + row.costCents, 0)
      return { plan, people: rows.length, revenueCents: revenue, costCents: cost, marginCents: marginOf({ revenue, cost }) }
    }).toSorted((x, y) => x.marginCents - y.marginCents)
  }

  const foundRows = (q: string, person: string, project: string) => {
    const asked = person || project || q
    const like = asked.toLowerCase()
    if (asked === "") return []
    const persons = people().filter((p) => p.id === asked || (person === "" && project === "" && (p.email.toLowerCase().includes(like) || p.name.toLowerCase().includes(like)))).map((p) => ({ kind: "Person", person: p.id, name: p.name, email: p.email, org: "", project: "" }))
    const projects = person === "" ? kept.projects.filter((p) => p.phase !== "Purged" && (p.project === asked || (project === "" && p.name.toLowerCase().includes(like)))).map((p) => ({ kind: "Project", person: "", name: p.name, email: "", org: p.org, project: p.project })) : []
    return [...persons, ...projects]
  }

  const buildRows = <A extends Place & { readonly who: string }>(rows: ReadonlyArray<A>) =>
    rows.map((row) => {
      const by = people().find((p) => p.id === row.who)
      return { ...row, name: kept.projects.find((p) => p.org === row.org && p.project === row.project)?.name ?? "", whoName: by?.name || by?.email || "" }
    })

  const lists = (url: URL, who: Person, headers: Headers): Response | undefined => {
    const path = url.pathname
    const org = url.searchParams.get("org") ?? ""
    const project = url.searchParams.get("project") ?? ""
    const person = url.searchParams.get("person") ?? ""
    const { limit, offset } = pageOf(url)
    const page = <A>(kind: string, rows: ReadonlyArray<A>) => json({ kind, items: rows.slice(offset, offset + limit), limit, offset })
    if (path === "/api/v1/lists/mine" && person !== "" && supporting(who, headers, path)) {
      const owner = people().find((p) => p.id === person)
      if (owner === undefined || !opened(who, headers, owner.org)) return json({ error: "open their account first" }, 403)
      return page("mine", kept.projects.filter((p) => p.org === owner.org && p.phase !== "Purged").map((p) => ({ org: p.org, project: p.project, name: p.name, changedAt: "changedAt" in p && typeof p.changedAt === "number" ? p.changedAt : 0, state: p.phase, access: "Owner" })))
    }
    if (!staffLists.test(path)) return undefined
    if (!supporting(who, headers, path)) return json({ error: "only staff read these" }, 403)
    if (org !== "" && !opened(who, headers, org)) return json({ error: "open the space first, with why" }, 403)
    const inPlace = <A extends Place>(rows: ReadonlyArray<A>) => rows.filter((row) => (org === "" || row.org === org) && (project === "" || row.project === project))
    if (path === "/api/v1/lists/margins") return page("margins", marginRows().filter((row) => person === "" || row.person === person))
    if (path === "/api/v1/lists/plans") return page("plans", planRows())
    if (path === "/api/v1/lists/rooms") return page("rooms", [])
    if (path === "/api/v1/lists/activity") {
      const own = kept.openings.filter((entry) => entry.person === who.id).toSorted((a, b) => b.at - a.at || a.id.localeCompare(b.id))
      return page("activity", own.map(({ org, seen, why, at }) => ({ org, seen, why, at })))
    }
    if (path === "/api/v1/lists/find") return page("find", foundRows((url.searchParams.get("q") ?? "").trim(), person, project))
    if (path === "/api/v1/lists/failures") return page("failures", buildRows(inPlace(kept.endings).filter((row) => row.outcome === "Failed").toSorted((a, b) => b.at - a.at)))
    if (path === "/api/v1/lists/builds") {
      const trace = url.searchParams.get("trace") ?? ""
      return page("builds", buildRows(inPlace(kept.endings).filter((row) => trace === "" || row.trace === trace).toSorted((a, b) => b.at - a.at)))
    }
    if (path === "/api/v1/lists/reports") return page("reports", inPlace(kept.reports).toSorted((a, b) => b.at - a.at).map((row) => ({ ...row, name: kept.projects.find((p) => p.org === row.org && p.project === row.project)?.name ?? "" })))
    if (path === "/api/v1/lists/calls") {
      const trace = url.searchParams.get("trace") ?? ""
      const rows = inPlace(kept.calls).filter((c) => (trace === "" || c.trace === trace) && opened(who, headers, c.org, true)).toSorted((a, b) => b.openedAt - a.openedAt)
      return page("calls", rows.map(({ asked: _asked, answered: _answered, ...row }) => row))
    }
    if (path.startsWith("/api/v1/calls/traces/")) {
      if (org === "" || project === "") return json({ error: "name the trace's org and project" }, 400)
      return opened(who, headers, org, true) ? json({ trace: decodeURIComponent(path.slice("/api/v1/calls/traces/".length)), org, project, runs: [] }) : json({ error: "only staff read a build's logs" }, 403)
    }
    const call = decodeURIComponent(path.slice("/api/v1/calls/".length))
    const found = inPlace(kept.calls).find((c) => c.call === call)
    if (found === undefined) return json({ error: `no call ${call}` }, 404)
    if (!opened(who, headers, found.org, true)) return json({ error: "only staff read a call's record" }, 403)
    return json({ call, org: found.org, project: found.project, state: {}, attempts: found.data.attempts, attempt: found.data.attempts, record: { asked: found.asked, answered: found.answered }, whole: null })
  }

  const namesFrame = () => frameEvent(next(), { claims: Object.entries(kept.names).flatMap(([project, name]) => {
    const at = kept.projects.find((p) => p.project === project)
    return at === undefined ? [] : [{ name, project: `${at.org}/${project}` }]
  }), reserved: kept.reserved })

  const personOf = (input: Record<string, unknown>) => people().find((p) => p.id === text(input.person))

  const accountOn = (person: Person, pausedFor: string) => {
    kept.suspended[person.id] = pausedFor
    save()
    tell(twins.identitySub(person), twins.orgFrame(person))
    return { value: { suspended: pausedFor !== "" }, seq: next() }
  }

  const named = (name: string, reserve: boolean) => {
    const held = Object.values(kept.names).includes(name)
    if (name === "" || (reserve ? held || kept.reserved.includes(name) : !kept.reserved.includes(name))) return undefined
    kept.reserved = reserve ? [...kept.reserved, name] : kept.reserved.filter((each) => each !== name)
    save()
    tell(namesSub, namesFrame())
    return { value: { reserved: kept.reserved }, seq: next() }
  }

  const projectAt = (input: Record<string, unknown>) => kept.projects.find((p) => p.org === text(input.org) && p.project === text(input.project))

  const part = (value: unknown) => (value === "ThePublished" ? "ThePublished" : "ThePreview")

  const projectReads = new Set(["builds_readBuild", "hosting_readHosting", "hosting_checkName", "hosting_readDomain", "review_readSharing", "chat_readConversation"])

  const perform = (tool: string, input: Record<string, unknown>, who: Person, headers: Headers): Done | undefined => {
    if (tool === "billing_readAccount") {
      const person = personOf(input)
      return person === undefined || !opened(who, headers, person.org) ? undefined : { value: twins.viewOf(twins.accountOf(person.id)), seq: 0 }
    }
    if (tool === "identity_suspend" || tool === "identity_reinstate") {
      const person = personOf(input)
      const suspended = (kept.suspended[person?.id ?? ""] ?? "") !== ""
      const why = text(input.reason).trim()
      if (person === undefined || suspended === (tool === "identity_suspend")) return undefined
      if (tool === "identity_suspend" && (why === "" || why.length > 500)) return undefined
      return accountOn(person, tool === "identity_suspend" ? why : "")
    }
    if (tool === "hosting_reserveName" || tool === "hosting_unreserveName") return named(text(input.name).trim().toLowerCase(), tool === "hosting_reserveName")
    if (tool === "hosting_findDomain") {
      const asked = text(input.host).trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")
      const held = [asked, `www.${asked}`].flatMap((host) => kept.domains[host] ?? []).find((d) => d.app !== "")
      return { value: held === undefined ? { host: asked, app: "" } : { host: held.host, app: held.app }, seq: 0 }
    }
    const at = projectAt(input)
    const owner = at === undefined ? undefined : ownerOf(at.org)
    if (at === undefined || owner === undefined) return undefined
    if (tool === "hosting_takeDown") return text(input.why).trim() !== "" && twins.takeDown(at.project, part(input.part), text(input.why).trim()) ? { value: null, seq: next() } : undefined
    if (tool === "hosting_reinstate") return twins.reinstate(at.project, part(input.part)) ? { value: null, seq: next() } : undefined
    if (tool === "review_takeDown" || tool === "review_putBack") return twins.projectTool(tool, input, owner, at)
    if (projectReads.has(tool) && opened(who, headers, at.org)) return twins.projectTool(tool, input, owner, at)
    return undefined
  }

  const tool = (name: string, body: unknown, who: Person, headers: Headers): Response | undefined => {
    if (!supporting(who, headers, "")) return undefined
    const done = perform(name, isRecord(body) ? body : {}, who, headers)
    return json(done === undefined ? { kind: "refused", why: { kind: "NotPermitted", needs: "an opening of this space, with why" } } : { kind: "done", ...done })
  }

  const watched = (sub: string, who: Person, headers: Headers): string | undefined => {
    if (!supporting(who, headers, "")) return undefined
    if (sub === namesSub) return namesFrame()
    const person = people().find((p) => sub === twins.identitySub(p))
    if (person !== undefined) return opened(who, headers, person.org) ? twins.orgFrame(person) : undefined
    const payer = people().find((p) => twins.billingFrame(sub, p) !== undefined)
    return payer === undefined || !opened(who, headers, payer.org) ? undefined : twins.billingFrame(sub, payer)
  }

  return { isStaff, supporting, opened, posted, lists, tool, watched }
}
