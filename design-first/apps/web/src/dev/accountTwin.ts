// spec/web/index.md, "Story: Choose a plan and know what is left"; spec/web/index.md, "Story: Work with my teams"; spec/web/index.md, "Story: Choose what I see"; spec/billing/index.md, "Story: Choose a plan"; spec/identity/index.md, "Story: Work as a team"
import { ids, type RecordRow, spaceOf } from "@vc/kit"
import { topUp, canTopUp, orderOpened, orderPaid, authorizeUsage, canAuthorizeUsage, settleUsage, canSettleUsage, canTickPoints, tickPoints, afterMonths, creditInvoice, type Account, type Party, canCancelPlan, canChanged, canCommit, canLapsed, canOpenPortal, canRelease, canReserve, canStartCheckout, canSubscribed, changed, commit, initial as noAccount, lapsed, left, monthEnd, newPeriod, opened, openPortal, portalOpened, release, reserve, startCheckout, subscribed } from "../../gen/billing.ts"
import { plans, annualPlan, pointCents, priceOf, weightOf, allowed, type PaidPlan, creditCents, type Work } from "../../gen/billing__prices.ts"
import type { Why } from "../../gen/chat.ts"
import type { Size } from "../../gen/models__sizes.ts"
import { initial as noOrg, retentionDays, type Phase, type Role } from "../../gen/identity.ts"
import { memberActions, restoreDays, teamActions } from "../../gen/web.ts"
import type { Done } from "./designTwin.vibe"

export interface Person {
  readonly id: string
  readonly name: string
  readonly email: string
  readonly org: string
}

export interface Team {
  readonly org: string
  name: string
  phase: Phase
  deletedAt?: number
  owners: Array<string>
  members: Array<string>
  invited: Array<string>
}

export interface Device {
  readonly token: string
  readonly userAgent: string
  readonly updatedAt: number
}

export type RecordEntry = Omit<RecordRow, "kind" | "op" | "orgId">

export interface Passkey {
  readonly id: string
  readonly createdAt: number
}

export interface AccountKept {
  person: Person | undefined
  people: Array<Person>
  signedIn: boolean
  here: string
  projects: Array<{ readonly org: string; readonly project: string; readonly name: string; readonly phase: string }>
  designs: Record<string, { readonly state: { readonly doc: unknown } }>
  teams: Array<Team>
  accounts: Record<string, Account>
  advanced: Record<string, boolean>
  devices: Record<string, Array<Device>>
  record: Record<string, Array<RecordEntry>>
  passkeys: Record<string, Array<Passkey>>
  passkeyAt: Record<string, number>
  suspended: Record<string, string>
}

export type Spender = Extract<Party, "Chat" | "Builds">

export interface TwinClock {
  readonly now: () => number
  readonly next: () => number
  readonly save: () => void
  readonly tell: (sub: string, text: string) => void
}

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

export const text = (value: unknown) => (typeof value === "string" ? value : "")

export const frameEvent = (seq: number, state: unknown = {}) => `event: frame\ndata: ${JSON.stringify({ frame: { seq, state } })}\n\n`

const nameOf = (email: string) => {
  const local = email.split("@")[0] ?? email
  return local.charAt(0).toUpperCase() + local.slice(1)
}

export function makeBillingTwin(kept: AccountKept, { now, next, save, tell }: TwinClock) {
  const accountOf = (id: string) => {
    const current = kept.accounts[id]
    if (current) {
      const at = now()
      if (!canTickPoints(current, at, "Platform")) return current
      kept.accounts[id] = tickPoints(current, at, "Platform")
      return kept.accounts[id]
    }
    const starts = now()
    kept.accounts[id] = newPeriod(noAccount, starts, monthEnd(starts, starts), "Platform")
    return kept.accounts[id]
  }

  const billingSub = (id: string) => `person:${id}/billing/`

  const viewOf = (a: Account) => ({ account: a, points: pointCents(left(a)) / 100, credits: creditCents(left(a)) / 100, allowance: creditCents(a.granted) / 100 })

  const setAccount = (id: string, a: Account) => {
    kept.accounts[id] = a
    save()
    tell(billingSub(id), frameEvent(next(), a))
  }

  const later = (job: () => void) => {
    void Promise.resolve().then(job)
  }

  const isPaidPlan = (plan: string): plan is PaidPlan => plans.some((offered) => offered !== "Free" && offered === plan)

  const billingTool = (tool: string, input: Record<string, unknown>, who: Person): Done | undefined => {
    if (text(input.person) !== who.id) return undefined
    const a = accountOf(who.id)
    const plan = text(input.plan)
    if (tool === "billing_readAccount") return { value: viewOf(a), seq: 0 }
    if (tool === "billing_topUp" && canTopUp(a, text(input.order), "Person")) {
      const order = text(input.order)
      setAccount(who.id, topUp(a, order, "Person"))
      later(() => setAccount(who.id, orderOpened(accountOf(who.id), order, order, `http://slop.localhost/__stripe/credits/${order}`, "Platform")))
      return { value: viewOf(accountOf(who.id)), seq: next() }
    }
    const back = text(input.back)
    if (tool === "billing_startCheckout" && isPaidPlan(plan) && canStartCheckout(a, plan, back, "Person")) {
      const started = startCheckout(a, plan, back, "Person")
      setAccount(who.id, started)
      const session = `cs_${ids.make("IdemKey").slice(-12)}`
      later(() => setAccount(who.id, opened(accountOf(who.id), session, `http://slop.localhost/__stripe/checkout/${session}`, started.session, plan, "Platform")))
      return { value: viewOf(accountOf(who.id)), seq: next() }
    }
    if (tool === "billing_cancelPlan" && canCancelPlan(a, "Person")) {
      const eventId = `evt_${ids.make("IdemKey").slice(-12)}`
      later(() => {
        const current = accountOf(who.id)
        const made = now()
        const pair = { plan: current.plan, nextPlan: current.plan }
        if (canChanged(current, eventId, current.subscription, pair, true, made, "Stripe")) setAccount(who.id, changed(current, eventId, current.subscription, pair, true, made, "Stripe"))
      })
      return { value: viewOf(a), seq: next() }
    }
    const target = isPaidPlan(plan) ? plan : "Free"
    if (tool === "billing_openPortal" && canOpenPortal(a, target, "Person")) {
      setAccount(who.id, openPortal(a, target, "Person"))
      later(() => setAccount(who.id, portalOpened(accountOf(who.id), `http://slop.localhost/__stripe/portal/${ids.make("IdemKey").slice(-12)}`, target, "Platform")))
      return { value: viewOf(accountOf(who.id)), seq: next() }
    }
    return undefined
  }

  const stripe = (url: string, picked?: PaidPlan): string => {
    const payer = Object.keys(kept.accounts).find((id) => kept.accounts[id]?.orders.some((order) => order.about === "credits" && order.checkout === url && order.stage === "Open"))
    if (payer !== undefined) {
      const account = accountOf(payer)
      const order = account.orders.find((order) => order.checkout === url)
      if (order !== undefined) setAccount(payer, orderPaid(account, `evt_${order.id}`, order.id, `pi_${order.id}`, now(), "Stripe"))
      return "/billing"
    }
    const id = Object.keys(kept.accounts).find((each) => kept.accounts[each]?.checkout === url)
    const a = id === undefined ? undefined : kept.accounts[id]
    if (id !== undefined && a !== undefined) {
      const eventId = `evt_${ids.make("IdemKey").slice(-12)}`
      const sub = `sub_${ids.make("IdemKey").slice(-12)}`
      const customer = `cus_${id.slice(-12)}`
      const starts = now()
      const ends = afterMonths(starts, annualPlan(a.asked) ? 12 : 1)
      const pair = { plan: a.asked, nextPlan: a.asked }
      if (canSubscribed(a, eventId, sub, customer, pair, false, starts, ends, starts, "Stripe")) {
        const active = subscribed(a, eventId, sub, customer, pair, false, starts, ends, starts, "Stripe")
        setAccount(id, creditInvoice(active, `invoice_${eventId}`, sub, a.asked, priceOf(a.asked), starts, ends, starts, "Stripe"))
      }
      return `${a.back === "" ? "/plan" : a.back}?checkout=done`
    }
    const held = Object.keys(kept.accounts).find((each) => kept.accounts[each]?.portal === url)
    const b = held === undefined ? undefined : kept.accounts[held]
    if (held !== undefined && b !== undefined && picked !== undefined) {
      const eventId = `evt_${ids.make("IdemKey").slice(-12)}`
      const made = now()
      const scheduled = (annualPlan(b.plan) && !annualPlan(picked)) || priceOf(picked) < priceOf(b.plan)
      const pair = { plan: scheduled ? b.plan : picked, nextPlan: picked }
      if (canChanged(b, eventId, b.subscription, pair, false, made, "Stripe")) setAccount(held, changed(b, eventId, b.subscription, pair, false, made, "Stripe"))
    }
    return url.startsWith("http://slop.localhost/__stripe/portal/") ? "/plan" : url
  }

  const billingFrame = (sub: string, who: Person) => (sub === billingSub(who.id) ? frameEvent(next(), accountOf(who.id)) : undefined)

  const hold = (id: string, held: string, size: Size, work: Work = "Send", party: Spender = "Chat"): Why => {
    const a = accountOf(id)
    if (!canReserve(a, held, work, size, party)) return "NoReason"
    const after = reserve(a, held, work, size, party)
    if (after === a) return a.closed ? "Closed" : allowed(a.plan, work, size) ? "OutOfCalls" : "NotOnPlan"
    const source = party === "Chat" ? held.slice(0, held.lastIndexOf("/")) : "dev-provider"
    const kind = party === "Chat" ? "SurplusChat" : "SurplusBuild"
    if (!canAuthorizeUsage(after, held, source, kind, weightOf(size), "Platform")) return "OutOfCalls"
    setAccount(id, authorizeUsage(after, held, source, kind, weightOf(size), "Platform"))
    return "NoReason"
  }

  const settle = (id: string, held: string, used: boolean, party: Spender = "Chat") => {
    let a = accountOf(id)
    const usage = a.usages.find((u) => u.id === held)
    if (usage && canSettleUsage(a, held, usage.source, usage.reserved / 5, held, true, "Platform")) {
      a = settleUsage(a, held, usage.source, usage.reserved / 5, held, true, "Platform")
      setAccount(id, a)
    }
    if (used && canCommit(a, held, party)) setAccount(id, commit(a, held, party))
    else if (!used && canRelease(a, held, party)) setAccount(id, release(a, held, party))
  }

  const endSubscription = (id: string) => {
    const a = accountOf(id)
    const event = [a, `evt_${ids.make("IdemKey").slice(-12)}`, a.subscription, a.periodEnds, monthEnd(a.periodEnds, a.periodEnds), "Stripe"] as const
    if (!canLapsed(...event)) return false
    setAccount(id, lapsed(...event))
    return true
  }

  const recordUsage = (id: string, times: number) => {
    for (let n = 0; n < times; n += 1) {
      const operation = `project:${id}/${ids.make("IdemKey")}`
      if (hold(id, operation, "Normal") !== "NoReason") break
      settle(id, operation, true)
    }
  }

  return { billingTool, stripe, billingFrame, hold, settle, accountOf, setAccount, viewOf, endSubscription, recordUsage }
}

export function makePeopleTwin(kept: AccountKept, { now, next, save, tell }: TwinClock) {
  const someone = (email: string): Person => {
    const known = kept.people.find((p) => p.email === email) ?? (kept.person?.email === email ? kept.person : undefined)
    if (known !== undefined) return known
    const id = ids.make("PersonId")
    const made = { id, name: nameOf(email), email, org: spaceOf(id) }
    kept.people.push(made)
    return made
  }

  const addDevice = (who: Person, userAgent: string) => {
    const token = `session_${ids.make("IdemKey").slice(-12)}`
    kept.devices[who.id] = [...(kept.devices[who.id] ?? []), { token, userAgent, updatedAt: now() }]
    return token
  }

  const daysDeleted = (t: Team) => t.deletedAt === undefined ? retentionDays : Math.max(0, Math.floor((now() - t.deletedAt) / 86_400_000))
  const isRetained = (t: Team) => t.phase === "Active" || (t.phase === "Deleted" && daysDeleted(t) < retentionDays)
  const retained = (org: string) => kept.teams.find((t) => t.org === org && isRetained(t))
  const live = (org: string) => kept.teams.find((t) => t.org === org && t.phase === "Active")

  const roleIn = (t: Team, who: Person): Role =>
    t.owners.includes(who.id) ? "Owner" : t.members.includes(who.id) ? "Member" : t.invited.includes(who.email) ? "Invited" : "Outsider"

  const teamPlace = (t: Team, who: Person) => ({
    ...noOrg, space: "Team" as const, name: t.name, phase: t.phase, watched: roleIn(t, who),
    owners: t.owners.length, members: t.members.length, daysDeleted: t.phase === "Deleted" ? daysDeleted(t) : 0,
  })

  const viewIn = (t: Team, who: Person) => ({ role: roleIn(t, who), owners: t.owners.length, members: t.members.length })

  const roleOfKey = (t: Team, key: string): Role =>
    t.owners.includes(key) ? "Owner" : t.members.includes(key) ? "Member" : t.invited.some((email) => `invite:${email}` === key) ? "Invited" : "Outsider"

  const identitySub = (who: Person) => `org:${who.org}/identity/${who.id}`

  const orgFrame = (who: Person) => frameEvent(next(), { ...noOrg, space: "Own", watched: "Owner", hasAccount: true, advanced: kept.advanced[who.id] === true, suspended: (kept.suspended[who.id] ?? "") !== "", pausedFor: kept.suspended[who.id] ?? "" })

  const without = (list: Array<string>, item: string) => list.filter((each) => each !== item)

  const lastOwnerOfOthers = (who: Person) => kept.teams.some((t) => t.phase === "Active" && t.owners.length === 1 && t.owners[0] === who.id && t.members.length > 0)

  const ownsRecord = (org: string, who: Person) => org === who.org || retained(org)?.owners.includes(who.id) === true

  const teamTool = (tool: string, input: Record<string, unknown>, who: Person): boolean => {
    const org = text(input.org)
    const key = text(input.key)
    if (tool === "identity_makeSpace") {
      if (text(input.space) !== "Team" || ids.parse("OrgId", org) === undefined || kept.teams.some((t) => t.org === org) || org === who.org) return false
      kept.teams.push({ org, name: text(input.name) || "Team", phase: "Active", owners: [who.id], members: [], invited: [] })
      return true
    }
    if (tool === "identity_setAdvanced") {
      if (org !== who.org || key !== who.id || typeof input.on !== "boolean") return false
      kept.advanced[who.id] = input.on
      tell(identitySub(who), orgFrame(who))
      return true
    }
    if (tool === "identity_exportRecord") return key === who.id && ownsRecord(org, who)
    if (tool === "identity_deleteAccount") {
      if (org !== who.org || key !== who.id || lastOwnerOfOthers(who)) return false
      kept.teams = kept.teams.flatMap((t) => (t.owners.includes(who.id) && t.owners.length === 1 ? [] : [{ ...t, owners: without(t.owners, who.id), members: without(t.members, who.id), invited: without(t.invited, who.email) }]))
      kept.projects = kept.projects.filter((p) => p.org !== who.org)
      kept.people = kept.people.filter((p) => p.id !== who.id)
      kept.person = undefined
      kept.signedIn = false
      return true
    }
    if (tool === "identity_restore") {
      const closed = retained(org)
      if (!closed || key !== who.id || kept.suspended[who.id] || restoreDays(teamPlace(closed, who)) <= 0) return false
      closed.phase = "Active"
      delete closed.deletedAt
      return true
    }
    const t = live(org)
    if (t === undefined) return false
    const can = teamActions(viewIn(t, who))
    const mine = roleIn(t, who)
    if (tool === "identity_renameOrganization") {
      if (!can.includes("RenameTeam") || text(input.name) === "") return false
      t.name = text(input.name)
      return true
    }
    if (tool === "identity_closeOrganization") {
      if (!can.includes("DeleteTeam") || kept.suspended[who.id]) return false
      t.phase = "Deleted"
      t.deletedAt = now()
      t.invited = []
      return true
    }
    if (tool === "identity_invite") {
      const email = text(input.email).toLowerCase()
      const already = t.invited.includes(email) || kept.people.some((p) => p.email === email && roleIn(t, p) !== "Outsider")
      if (!can.includes("AddPerson") || email === "" || already) return false
      t.invited.push(email)
      return true
    }
    if (tool === "identity_acceptInvite") {
      if (!can.includes("JoinTeam") || key !== who.id) return false
      t.invited = without(t.invited, who.email)
      t.members.push(who.id)
      return true
    }
    if (tool === "identity_leave") {
      if (!can.includes("LeaveTeam") || key !== who.id) return false
      t.owners = without(t.owners, who.id)
      t.members = without(t.members, who.id)
      return true
    }
    const acts = memberActions(mine, roleOfKey(t, key), t.owners.length)
    if (tool === "identity_cancelInvite" && acts.includes("CancelInvite")) {
      t.invited = t.invited.filter((email) => `invite:${email}` !== key)
      return true
    }
    if (tool === "identity_remove" && acts.includes("RemoveMember") && key !== who.id) {
      t.owners = without(t.owners, key)
      t.members = without(t.members, key)
      return true
    }
    if (tool === "identity_changeRole" && acts.includes("MakeOwner") && text(input.role) === "Owner") {
      t.members = without(t.members, key)
      t.owners.push(key)
      return true
    }
    return false
  }

  const spaceRow = (org: string, space: "Own" | "Team", name: string, watched: Role, phase: Phase = "Active") => ({ org, space, name, watched, phase, suspended: false })

  const memberRow = (key: string, watched: Role) => {
    const p = kept.people.find((each) => each.id === key) ?? (kept.person?.id === key ? kept.person : undefined)
    return { key, name: p?.name ?? "", email: p?.email ?? "", watched }
  }

  const lists = (url: URL, who: Person): Response | undefined => {
    const path = url.pathname
    const org = url.searchParams.get("org") ?? ""
    if (path === "/api/v1/lists/spaces") {
      const teams = kept.teams.flatMap((t) => (!isRetained(t) || roleIn(t, who) === "Outsider" ? [] : [spaceRow(t.org, "Team", t.name, roleIn(t, who), t.phase)]))
      const items = [spaceRow(who.org, "Own", "", "Owner"), ...teams]
      const { limit, offset } = pageOf(url)
      return json({ kind: "spaces", person: who.id, items: items.slice(offset, offset + limit), limit, offset })
    }
    if (path === "/api/v1/lists/members") {
      const t = live(org)
      if (t === undefined || (roleIn(t, who) !== "Owner" && roleIn(t, who) !== "Member")) return json({ error: "forbidden" }, 403)
      const items = [...t.owners.map((key) => memberRow(key, "Owner")), ...t.members.map((key) => memberRow(key, "Member")), ...t.invited.map((email) => ({ key: `invite:${email}`, name: "", email, watched: "Invited" }))]
      const { limit, offset } = pageOf(url)
      return json({ kind: "members", org, items: items.slice(offset, offset + limit), limit, offset })
    }
    if (path === "/api/v1/lists/record") {
      const through = url.searchParams.get("recordThrough")
      if (!ownsRecord(org, who) || (through !== null && url.searchParams.get("person") !== who.id)) return json({ error: "forbidden" }, 403)
      const area = url.searchParams.get("area")
      const { limit, offset } = pageOf(url)
      const cutoff = through === null || through === "latest" ? Number.MAX_SAFE_INTEGER : Number(through)
      const entries = (kept.record[org === who.org ? who.id : org] ?? []).filter((entry) => entry.at <= cutoff && (area === null || entry.area === area)).toSorted((a, b) => b.at - a.at || a.entry.localeCompare(b.entry))
      const snapshot = through === null ? {} : { person: who.id, recordThrough: offset === 0 ? entries[0]?.at ?? 0 : cutoff, total: entries.length }
      return json({ kind: "record", org, items: entries.slice(offset, offset + limit), limit, offset, ...snapshot })
    }
    if (path === "/auth/passkey/list-user-passkeys") return json(kept.passkeys[who.id] ?? [])
    if (path === "/auth/list-sessions") return json((kept.devices[who.id] ?? []).map((d) => ({ token: d.token, userAgent: d.userAgent, updatedAt: d.updatedAt })))
    return undefined
  }

  const freshPasskey = () => now() - (kept.passkeyAt[kept.here] ?? -Infinity) <= 5 * 60 * 1000

  const needsAFreshPasskey = (who: Person) => (kept.passkeys[who.id] ?? []).length > 0 && !freshPasskey()

  const refusedWithoutAPasskey = () => json({ message: "adding or removing a passkey needs a passkey you already have, presented in the last five minutes" }, 403)

  const passkeyOptions = (who: Person): Response => {
    if (needsAFreshPasskey(who)) return refusedWithoutAPasskey()
    return json({ challenge: "Y2hhbGxlbmdl", rp: { id: "slop.localhost", name: "slop.tech" }, user: { id: "dXNlcg", name: who.email, displayName: who.name }, pubKeyCredParams: [{ type: "public-key", alg: -7 }], excludeCredentials: (kept.passkeys[who.id] ?? []).map((key) => ({ id: key.id, type: "public-key" })) })
  }

  const passkeyOf = (id: string) => kept.people.find((p) => (kept.passkeys[p.id] ?? []).some((key) => key.id === id)) ?? (kept.person !== undefined && (kept.passkeys[kept.person.id] ?? []).some((key) => key.id === id) ? kept.person : undefined)

  const passkeyChange = (path: string, body: unknown, who: Person): Response | undefined => {
    const response = isRecord(body) && isRecord(body.response) ? body.response : {}
    if (path === "/auth/passkey/verify-registration") {
      if (needsAFreshPasskey(who) || text(response.id) === "") return refusedWithoutAPasskey()
      kept.passkeys[who.id] = [...(kept.passkeys[who.id] ?? []), { id: text(response.id), createdAt: now() }]
      save()
      return json({ id: text(response.id) })
    }
    if (path === "/auth/passkey/delete-passkey") {
      if ((kept.passkeys[who.id] ?? []).length <= 1) return json({ message: "your last passkey stays: only deleting the account removes it" }, 403)
      if (needsAFreshPasskey(who)) return refusedWithoutAPasskey()
      kept.passkeys[who.id] = (kept.passkeys[who.id] ?? []).filter((key) => key.id !== text(isRecord(body) ? body.id : ""))
      save()
      return json({ status: true })
    }
    return undefined
  }

  const passkeySignedIn = (here: string) => {
    kept.passkeyAt[here] = now()
    save()
  }

  const signOutFailures: Array<number> = []
  const signOut = (who: Person | undefined) => {
    const status = signOutFailures.shift()
    if (status !== undefined) return json({ success: false }, status)
    if (who !== undefined) kept.devices[who.id] = (kept.devices[who.id] ?? []).filter((d) => d.token !== kept.here)
    kept.signedIn = false
    save()
    return json({ success: true })
  }

  const revoke = (path: string, body: unknown, who: Person): Response | undefined => {
    if (path === "/auth/revoke-session") {
      const token = text(isRecord(body) ? body.token : "")
      kept.devices[who.id] = (kept.devices[who.id] ?? []).filter((d) => d.token !== token || d.token === kept.here)
      save()
      return json({ status: true })
    }
    if (path === "/auth/revoke-other-sessions") {
      kept.devices[who.id] = (kept.devices[who.id] ?? []).filter((d) => d.token === kept.here)
      save()
      return json({ status: true })
    }
    return undefined
  }

  const identityFrame = (sub: string, who: Person) => {
    if (sub === identitySub(who)) return orgFrame(who)
    const team = kept.teams.find((t) => sub === `org:${t.org}/identity/${who.id}` && roleIn(t, who) === "Owner" && isRetained(t))
    return team === undefined ? undefined : frameEvent(next(), teamPlace(team, who))
  }

  const recorded = (email: string, times: number, entry: (p: Person, at: number) => RecordEntry) => {
    const p = someone(email)
    const at = now()
    kept.record[p.id] = [...(kept.record[p.id] ?? []), ...Array.from({ length: times }, (_, n) => entry(p, at + n))]
    save()
    tell(`list:${p.org}:record`, `event: list_invalidated\ndata: ${JSON.stringify({ kind: "record", updatedAt: now() })}\n\n`)
  }

  const controls = {
    failNextSignOut: (status: number) => void signOutFailures.push(status),
    signInElsewhere: (email: string, userAgent: string) => {
      addDevice(someone(email), userAgent)
      save()
    },
    staffRead: (email: string, what: string, about: string, times = 1) => recorded(email, times, (_p, at) => ({ entry: ids.make("IdemKey"), area: "Staff", who: `staff:${ids.make("PersonId")}`, what, about, at })),
    published: (email: string, times: number) => recorded(email, times, (p, at) => ({ entry: ids.make("IdemKey"), area: "Publishing", who: `person:${p.id}`, what: "publish", about: "shop", at: at + 1 })),
    passkey: (email: string, id: string) => {
      const p = someone(email)
      kept.passkeys[p.id] = [...(kept.passkeys[p.id] ?? []), { id, createdAt: now() }]
      save()
    },
  }

  return { someone, addDevice, teamTool, lists, signOut, revoke, identityFrame, identitySub, orgFrame, passkeyOptions, passkeyOf, passkeyChange, passkeySignedIn, controls }
}

export function pageOf(url: URL): { readonly limit: number; readonly offset: number } {
  const rawLimit = Number(url.searchParams.get("limit") ?? "50")
  const rawOffset = Number(url.searchParams.get("offset") ?? "0")
  return {
    limit: Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(200, Math.floor(rawLimit)) : 50,
    offset: Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0,
  }
}
