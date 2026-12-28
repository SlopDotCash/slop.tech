// spec/web/index.md, "Story: Find and manage my projects"; spec/web/index.md, "Story: Send from the workspace"; spec/chat/index.md, "Story: Design by chatting"; spec/identity/index.md, "Story: Sign in and stay signed in"; spec/design/index.md, "Story: Reach the design from the web"; spec/web/index.md, "Story: Choose a plan and know what is left"; spec/web/index.md, "Story: Work with my teams"; spec/web/index.md, "Story: Choose what I see"; spec/billing/index.md, "Story: Choose a plan"; spec/identity/index.md, "Story: Work as a team"
import { ids, leadingZeros, placeOf } from "@vc/kit"
import { initial as noAccount, parseState as parseAccount } from "../../gen/billing.ts"
import type { PaidPlan } from "../../gen/billing__prices.ts"
import { parseState as parseChat } from "../../gen/chat.ts"
import { puzzleMs } from "../../gen/hosting.ts"
import { parseState as parseDomain } from "../../gen/hosting__domains.ts"
import { partsNeeded } from "../../gen/projects.ts"
import { type AccountKept, frameEvent, isRecord, json, makeBillingTwin, makePeopleTwin, pageOf, type Person, type Team, type TwinClock, text } from "./accountTwin.ts"
import { type AppKept, makeAppTwin } from "./appTwin.ts"
import { type DomainKept, domainTools, freshDomainToken, makeDomainTwin } from "./domainTwin.ts"
import { makeStaffTwin, type StaffKept } from "./staffTwin.ts"
import { type ChatKept, type HelperChange, type Helper, type Landed, makeChatTwin } from "./chatTwin.ts"
import { type Done, designTool, freshDesign, landTurn, reads, type TwinDesign, wholeOf } from "./designTwin.vibe"
import { parseJson } from "../shell/browser.ts"
import { withQuery } from "../routes.ts"
import { providers } from "../session.vibe"
import { makeShareTwin, projectSub, type Role, type ShareKept, type Visitor } from "./shareTwin.ts"
import { consumeTurnstileProof } from "./turnstileTwin.ts"

export type TwinPhase = "Provisioning" | "Active" | "Deleted"

export interface TwinProject {
  readonly org: string
  readonly project: string
  readonly name: string
  readonly phase: TwinPhase
  readonly provisioned?: number
  readonly changedAt: number
  readonly prompt?: string
}

interface Kept extends AccountKept, ChatKept, ShareKept, AppKept, DomainKept, StaffKept {
  projects: Array<TwinProject>
  replies: Record<string, unknown>
  designs: Record<string, TwinDesign>
  pages: Record<string, string>
}

export interface ControlTwin {
  readonly fetch: typeof globalThis.fetch
  readonly openLink: (email: string, failure?: "expired") => string | undefined
  readonly finishProvider: (url: string, failure?: "cancel") => string | undefined
  readonly projects: () => ReadonlyArray<TwinProject>
  readonly tools: () => ReadonlyArray<string>
  readonly failNextList: (status: number) => void
  readonly failNextSignOut: (status: number) => void
  readonly failNextRead: () => void
  readonly stripe: (url: string, picked?: PaidPlan) => string
  readonly endSubscription: (email: string) => boolean
  readonly signInElsewhere: (email: string, userAgent: string) => void
  readonly staffRead: (email: string, what: string, about: string, times?: number) => void
  readonly passkey: (email: string, id: string) => void
  readonly published: (email: string, times: number) => void
  readonly recordUsage: (email: string, times: number) => void
  readonly teams: () => ReadonlyArray<Team>
  readonly advanceSetup: (project: string) => boolean
  readonly advanceBuild: (project: string) => boolean
  readonly failBuild: (project: string) => boolean
  readonly takeDown: (project: string, part: "ThePreview" | "ThePublished", why: string) => boolean
  readonly reinstate: (project: string, part: "ThePreview" | "ThePublished") => boolean
  readonly forgetCode: (project: string, version: number) => boolean
  readonly domainSeen: (project: string) => boolean
}

export interface ControlTwinOptions {
  readonly storage?: Storage
  readonly now?: () => number
  readonly helper?: Helper
  readonly setupByHand?: boolean
  readonly buildByHand?: boolean
  readonly staff?: ReadonlyArray<string>
  readonly turnstile?: string
}

const storageKey = "slop.control-twin"

const humanCheckAt = (siteKey: string | undefined, path: string, method: string, headers: Headers): Response | undefined => {
  if (path === "/auth/human-check") return json(siteKey === undefined ? { check: "none" } : { check: "turnstile", siteKey, script: "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" })
  const unproven = siteKey !== undefined && path === "/auth/sign-in/magic-link" && method === "POST" && !consumeTurnstileProof(siteKey, headers.get("cf-turnstile-response"))
  return unproven ? json({ message: "human verification failed: invalid-input-response" }, 403) : undefined
}

const restore = (storage: Storage | undefined): Kept => {
  const raw = storage?.getItem(storageKey)
  const parsed = raw ? parseJson(raw) : undefined
  const fresh: Kept = { person: undefined, people: [], signedIn: false, here: "", projects: [], replies: {}, designs: {}, pages: {}, talks: {}, drafts: {}, teams: [], accounts: {}, advanced: {}, devices: {}, record: {}, passkeys: {}, passkeyAt: {}, sharing: {}, reports: [], builds: {}, hosting: {}, bundles: {}, names: {}, calls: [], endings: [], cards: {}, domains: {}, suspended: {}, openings: [], reserved: [] }
  if (!isRecord(parsed)) return fresh
  const kept = { ...fresh, ...(parsed as unknown as Partial<Kept>) }
  for (const [id, account] of Object.entries(isRecord(parsed.accounts) ? parsed.accounts : {})) {
    if (!isRecord(account) || !isRecord(account.reminder)) continue
    const restored = parseAccount({ told: noAccount.told, failedAt: account.pastDue === true ? account.heardAt ?? noAccount.failedAt : noAccount.failedAt,
      reportedPlan: account.plan, planAt: account.heardAt ?? noAccount.planAt,
      ...account, reminder: { failed: false, page: "", ...account.reminder } })
    if (restored !== undefined) kept.accounts[id] = restored
  }
  for (const [id, talk] of Object.entries(isRecord(parsed.talks) ? parsed.talks : {})) {
    if (!isRecord(talk) || "provisioning" in talk) continue
    const restored = parseChat({ ...talk, provisioning: false })
    if (restored !== undefined) kept.talks[id] = restored
  }
  let issued = false
  for (const [host, domain] of Object.entries(isRecord(parsed.domains) ? parsed.domains : {})) {
    if (!isRecord(domain) || "lastTried" in domain) continue
    const recheck = !("token" in domain) && domain.purchase === "NotBought" && (domain.standing === "SettingUp" || domain.standing === "Active" || domain.standing === "NeedsAttention")
    const restored = parseDomain({
      token: "", attentionSince: 0, tries: 0, lastTried: 0, ...domain,
      ...(recheck ? { token: freshDomainToken(), standing: "SettingUp", problem: "NoProblem", checks: 0 } : {}),
    })
    if (restored === undefined) continue
    kept.domains[host] = restored
    issued ||= recheck
  }
  if (issued) storage?.setItem(storageKey, JSON.stringify(kept))
  return kept
}

const added = (now: ReadonlyArray<{ readonly id: number }>, was: ReadonlyArray<{ readonly id: number }>) => now.map((x) => x.id).filter((id) => !was.some((w) => w.id === id))

const appReads = ["builds_readBuild", "hosting_readHosting", "hosting_checkName", "hosting_readDomain"]

const readTools = new Set([...reads, ...appReads, "hosting_downloadSource", "billing_readAccount", "chat_readConversation", "review_readSharing"])

const ownerOnly = new Set(["projects_remove", "projects_restore", "review_choose", "review_invite", "review_uninvite"])

const viewerMay = new Set([...reads, ...appReads, "chat_readConversation", "design_comment", "review_report"])

const mayUse = (tool: string, role: Role) => (role === "Owner" ? tool !== "review_report" : role === "Editor" ? !ownerOnly.has(tool) : viewerMay.has(tool) && !["design_download", "design_readHistory", "design_readVersion"].includes(tool))

function makeWatchers() {
  const watchers = new Map<string, Set<ReadableStreamDefaultController<Uint8Array>>>()
  const encoder = new TextEncoder()
  const tell = (sub: string, text: string) => {
    const event = encoder.encode(text)
    for (const watcher of [...(watchers.get(sub) ?? [])]) watcher.enqueue(event)
  }
  const watch = (sub: string, signal: AbortSignal | undefined, first?: string, leave?: () => void) => {
    let mine: ReadableStreamDefaultController<Uint8Array> | undefined
    const listening = watchers.get(sub) ?? new Set()
    watchers.set(sub, listening)
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        mine = controller
        listening.add(controller)
        if (first !== undefined) controller.enqueue(encoder.encode(first))
        signal?.addEventListener("abort", () => {
          listening.delete(controller)
          leave?.()
          controller.close()
        })
      },
      cancel: () => {
        if (mine) listening.delete(mine)
        leave?.()
      },
    })
    return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } })
  }
  return { tell, watch }
}

type ProjectAddress = Parameters<typeof projectSub>[0]
const designSub = (project: ProjectAddress) => projectSub(project, "design", "design")
const chatSub = (project: ProjectAddress) => projectSub(project, "chat", "chat")

function update(kept: { projects: Array<TwinProject> }, project: string, from: TwinPhase, change: (p: TwinProject) => TwinProject) {
  const at = kept.projects.findIndex((p) => p.project === project && p.phase === from)
  if (at < 0) return false
  kept.projects[at] = change(kept.projects[at])
  return true
}

interface PageTwin {
  readonly kept: Kept
  readonly pageAt: ReturnType<typeof makeAppTwin>["pageAt"]
  readonly granted: ReturnType<typeof makeShareTwin>["granted"]
  readonly isStaff: ReturnType<typeof makeStaffTwin>["isStaff"]
  readonly now: () => number
  readonly save: () => void
  readonly puzzles: Map<string, { readonly host: string; readonly made: number }>
}

const twinZeros = 8

async function puzzleWorked(puzzles: PageTwin["puzzles"], host: string, proof: unknown, now: number): Promise<boolean> {
  const sent = text(proof)
  const cut = sent.lastIndexOf(".")
  if (cut < 0 || !/^\d{1,12}$/.test(sent.slice(cut + 1))) return false
  const puzzle = sent.slice(0, cut)
  const given = puzzles.get(puzzle)
  if (given?.host !== host || now < given.made || now >= given.made + puzzleMs) return false
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sent))
  return leadingZeros(new Uint8Array(hash)) >= twinZeros && puzzles.delete(puzzle)
}

async function answerPage({ kept, pageAt, granted, isStaff, now, save, puzzles }: PageTwin, url: URL, method: string, body: unknown, who: Person | undefined, headers: Headers): Promise<Response | undefined> {
  const reading = url.pathname === "/api/v1/page" && method === "GET"
  const asking = url.pathname === "/api/v1/page/puzzle" && method === "GET"
  if (!reading && !asking && (url.pathname !== "/api/v1/page/report" || method !== "POST")) return undefined
  const asked = isRecord(body) ? body : {}
  const host = reading || asking ? url.searchParams.get("host") ?? "" : text(asked.host)
  const found = pageAt(host)
  const p = found === undefined ? undefined : kept.projects.find((each) => each.org === found.at.org && each.project === found.at.project && each.phase === "Active")
  if (found === undefined || p === undefined) return json({ error: "not_found" }, 404)
  if (asking) {
    if (found.part === "preview" && !found.anyone) return json({ error: "not_found" }, 404)
    const made = now()
    for (const [key, given] of puzzles) if (made >= given.made + puzzleMs) puzzles.delete(key)
    const puzzle = crypto.randomUUID()
    puzzles.set(puzzle, { host, made })
    return json({ puzzle, zeros: twinZeros })
  }
  const owner = who?.org === p.org
  if (found.part === "preview" && !found.anyone && !owner && (!who || granted(who, p, "AppPreview") === "Closed")) return json({ error: "not_found" }, 404)
  if (reading) {
    const maker = (kept.people.find((each) => each.org === p.org)?.name ?? "").trim()
    return json({ app: p.name, maker, address: host, part: found.part, receipt: found.receipt, own: owner })
  }
  const why = text(asked.why).trim()
  if (why === "" || why.length > 500) return json({ error: "say what is wrong with the page, in at most 500 characters" }, 400)
  if (owner || (who && isStaff(who))) return json({ error: "forbidden" }, 403)
  if (asked.receipt !== found.receipt) return json({ error: "changed" }, 409)
  if (who === undefined && !(await puzzleWorked(puzzles, host, asked.proof, now()))) return json({ error: "puzzle_needed" }, 400)
  const visitor = who?.id ?? placeOf(headers.get("cf-connecting-ip") ?? "")
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([found.receipt, visitor])))
  const key = "page-report:" + Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")
  if (kept.replies[key] !== undefined) return json(kept.replies[key])
  kept.reports.push({ entry: ids.make("IdemKey"), org: found.at.org, project: found.at.project, part: found.part === "preview" ? "AppPreview" : "PublishedApp", why, who: `reviewer:${host}`, at: now() })
  kept.replies[key] = { reported: true }
  save()
  return json(kept.replies[key])
}

function mineList({ projects, cards }: Kept, who: Person, url: URL) {
  const one = url.searchParams.get("project")
  const { limit, offset } = pageOf(url)
  const items = projects
    .filter((p) => p.org === who.org && (one === null || p.project === one))
    .toSorted((a, b) => b.changedAt - a.changedAt)
    .slice(offset, offset + limit)
    .map((p) => ({ org: p.org, project: p.project, name: p.name, changedAt: p.changedAt, state: p.phase, access: "Owner", appSeq: cards[p.project] ?? 0 }))
  return json({ kind: "mine", person: who.id, items, limit, offset })
}

function signInPaths(body: unknown) {
  const callback = text(isRecord(body) ? body.callbackURL : "") || "/projects"
  const retry = text(isRecord(body) ? body.errorCallbackURL : "") || "/auth/error"
  return { callback, retry }
}

function providerTwin(signIn: (email: string) => void) {
  const pending = new Map<string, { email: string } & ReturnType<typeof signInPaths>>()
  return {
    start: (body: unknown) => {
      const provider = text(isRecord(body) ? body.provider : "")
      if (!providers.some((name) => name.toLowerCase() === provider)) return json({ message: "Choose an available sign-in method." }, 400)
      const url = `https://oauth.localhost/${provider}/${ids.make("IdemKey")}`
      pending.set(url, { email: `${provider}@example.com`, ...signInPaths(body) })
      return json({ url, redirect: true })
    },
    finishProvider: (url: string, failure?: "cancel") => {
      const entry = pending.get(url)
      if (!entry) return undefined
      pending.delete(url)
      if (failure) return withQuery(entry.retry, { error: "access_denied", error_description: "provider_detail" })
      signIn(entry.email)
      return entry.callback
    },
  }
}

function makeSetupTwin(kept: Kept, { next, now, tell }: TwinClock, ready: ReturnType<typeof makeChatTwin>["ready"], changed: () => void, byHand = false) {
  const projectFrame = (p: TwinProject) => frameEvent(next(), { name: p.name, phase: p.phase, provisioned: p.provisioned ?? 0 })

  const advanceSetup = (project: string) => {
    const p = kept.projects.find((each) => each.project === project)
    if (p === undefined || p.phase !== "Provisioning") return false
    const provisioned = byHand ? (p.provisioned ?? 0) + 1 : partsNeeded
    const updated: TwinProject = { ...p, provisioned, phase: provisioned === partsNeeded ? "Active" : "Provisioning", changedAt: now() }
    kept.projects = kept.projects.map((each) => each === p ? updated : each)
    tell(projectSub(p, "projects", project), projectFrame(updated))
    if (updated.phase === "Active") ready(updated, true)
    changed()
    return true
  }

  return { projectFrame, advanceSetup }
}

function helpTwin() {
  const questions = new Map<string, string>()
  return (who: Person, headers: Headers, body: unknown) => {
    const idem = headers.get("idempotency-key") ?? ""
    const question = isRecord(body) && Object.keys(body).length === 1 ? text(body.question).trim() : ""
    if (!/^[A-Za-z0-9_.:-]{1,128}$/.test(idem) || question === "" || question.length > 4000) return json({ error: "Invalid question" }, 400)
    const key = `${who.id}:${idem}`
    const previous = questions.get(key)
    if (previous !== undefined && previous !== question) return json({ error: "A different question used that submission ID." }, 409)
    questions.set(key, question)
    return json({ sent: true }, 202)
  }
}

export function makeControlTwin(options: ControlTwinOptions = {}): ControlTwin {
  const now = options.now ?? (() => Date.now())
  const kept = restore(options.storage)
  const links = new Map<string, ReturnType<typeof signInPaths>>()
  const askSupport = helpTwin()
  const called: Array<string> = []
  const failing: Array<number> = []
  let refusedReads = 0

  const save = () => options.storage?.setItem(storageKey, JSON.stringify(kept))

  let seq = 0
  const next = () => (seq += 1)
  const { tell, watch } = makeWatchers()

  const clock = { now, next, save, tell }
  const { billingTool, stripe, billingFrame, hold, settle, accountOf, setAccount, viewOf, endSubscription, recordUsage } = makeBillingTwin(kept, clock)
  const { someone, addDevice, teamTool, lists, signOut, revoke, identityFrame, identitySub, orgFrame, passkeyOptions, passkeyOf, passkeyChange, passkeySignedIn, controls: peopleControls } = makePeopleTwin(kept, clock)

  const signIn = (email: string) => {
    const who = someone(email)
    kept.person = who
    kept.signedIn = true
    kept.here = addDevice(who, typeof navigator === "undefined" ? "" : navigator.userAgent)
    save()
  }

  const social = providerTwin(signIn)
  const changed = () => {
    save()
    const who = kept.person
    if (who !== undefined) tell(`list:${who.id}:mine`, `event: list_invalidated\ndata: ${JSON.stringify({ kind: "mine", updatedAt: now() })}\n\n`)
    share.tellShared()
  }

  const designOf = (p: TwinProject) => (kept.designs[p.project] ??= freshDesign(now()))

  const cardMoved = (at: { readonly project: string }) => {
    kept.cards[at.project] = (kept.cards[at.project] ?? 0) + 1
    changed()
  }

  const told = (p: TwinProject, done: Done | undefined) => {
    if (done !== undefined && done.seq > 0) {
      tell(designSub(p), frameEvent(done.seq))
      cardMoved(p)
    }
    return done
  }

  const projectAt = (at: { readonly project: string }) => kept.projects.find((p) => p.project === at.project)

  const landFor = (at: { readonly project: string }, change: HelperChange & { readonly comments: ReadonlyArray<number> }, who: string): Landed | undefined => {
    const p = projectAt(at)
    if (p === undefined) return undefined
    const d = designOf(p)
    const before = d.state.doc
    if (told(p, landTurn(d, kept.pages, change, now(), who)) === undefined) return undefined
    return { revision: d.state.cursor, screens: added(d.state.doc.screens, before.screens), stories: added(d.state.doc.stories, before.stories) }
  }

  const shownIn = (at: { readonly project: string }) => {
    const p = projectAt(at)
    const d = p === undefined ? freshDesign(now()) : designOf(p)
    return { doc: d.state.doc, comments: d.state.comments, design: wholeOf(d, kept.pages), version: d.state.cursor }
  }

  const app = makeAppTwin(kept, clock, { hold, settle }, shownIn, projectAt, options.buildByHand === true, cardMoved)
  const share = makeShareTwin(kept, clock, someone, app.setAudience)

  const domains = makeDomainTwin(kept, clock, { accountOf, setAccount })

  const staffProject = (tool: string, input: Record<string, unknown>, owner: Person, at: { readonly project: string }) => {
    const p = projectAt(at)
    if (p === undefined) return undefined
    if (tool === "chat_readConversation") return { value: chat.chatTool(tool, input, owner, p), seq: 0 }
    return tool.startsWith("review_") ? share.reviewTool(tool, input, "Staff", undefined, p) : domainTools.has(tool) ? domains.domainTool(tool, input, owner, p, "Owner") : app.appTool(tool, input, owner, p, "Owner")
  }

  const staff = makeStaffTwin(kept, clock, options.staff ?? [], { accountOf, viewOf, billingFrame, identitySub, orgFrame, projectTool: staffProject, takeDown: app.controls.takeDown, reinstate: app.controls.reinstate })

  const chat = makeChatTwin(kept, clock, { hold, settle }, { shown: shownIn, land: landFor }, chatSub, options.helper)

  const person = () => (kept.signedIn ? kept.person : undefined)

  const { advanceSetup, projectFrame } = makeSetupTwin(kept, clock, chat.ready, changed, options.setupByHand)

  const projectTool = (tool: string, input: Record<string, unknown>, who: Person): boolean => {
    const project = text(input.project)
    if (tool === "projects_create") {
      if (kept.projects.some((p) => p.project === project) || ids.parse("ProjectId", project) === undefined) return false
      const prompt = text(input.prompt)
      const made: TwinProject = { org: who.org, project, name: text(input.name), phase: "Provisioning", changedAt: now(), ...(prompt ? { prompt } : {}) }
      kept.projects.push(made)
      chat.ready(made, false)
      if (prompt) chat.prompted(made, who, prompt)
      return true
    }
    if (tool === "projects_rename") return text(input.newName) !== "" && update(kept, project, "Active", (p) => ({ ...p, name: text(input.newName), changedAt: now() }))
    if (tool === "projects_remove") return update(kept, project, "Active", (p) => ({ ...p, phase: "Deleted", changedAt: now() }))
    if (tool === "projects_restore") return update(kept, project, "Deleted", (p) => ({ ...p, phase: "Active", changedAt: now() }))
    return false
  }

  const duplicate = (from: TwinProject, who: Person): Done | undefined => {
    if (from.phase !== "Active") return undefined
    const project = ids.make("ProjectId")
    const name = `Copy of ${from.name}`
    kept.projects.push({ org: who.org, project, name, phase: "Active", changedAt: now() })
    const design = kept.designs[from.project]
    if (design !== undefined) kept.designs[project] = structuredClone(design)
    return { value: { org: who.org, project, name }, seq: called.length }
  }

  const perform = (tool: string, input: Record<string, unknown>, who: Person): Done | undefined => {
    if (tool.startsWith("billing_")) return billingTool(tool, input, who)
    if (tool.startsWith("identity_")) {
      if (!teamTool(tool, input, who)) return undefined
      for (const each of kept.people) tell(`list:${each.id}:spaces`, `event: list_invalidated\ndata: ${JSON.stringify({ kind: "spaces", updatedAt: now() })}\n\n`)
      for (const team of kept.teams) tell(`list:${team.org}:members`, `event: list_invalidated\ndata: ${JSON.stringify({ kind: "members", updatedAt: now() })}\n\n`)
      return { value: null, seq: next() }
    }
    if (tool === "projects_create") return text(input.org) === who.org && projectTool(tool, input, who) ? { value: null, seq: called.length } : undefined
    const at = kept.projects.find((p) => p.project === text(input.project) && p.org === text(input.org))
    const role = at === undefined ? undefined : share.roleOf(who, at)
    if (at === undefined || role === undefined || !mayUse(tool, role)) return undefined
    if (tool.startsWith("review_")) return share.reviewTool(tool, input, role, who, at)
    if (tool === "projects_duplicate") return duplicate(at, who)
    if (domainTools.has(tool)) return at.phase === "Deleted" ? undefined : domains.domainTool(tool, input, who, at, role)
    if (tool.startsWith("builds_") || tool.startsWith("hosting_")) return at.phase === "Deleted" ? undefined : app.appTool(tool, input, who, at, role)
    if (!tool.startsWith("design_") && !tool.startsWith("chat_")) return projectTool(tool, input, who) ? { value: null, seq: called.length } : undefined
    if (at.phase === "Deleted") return undefined
    if (!tool.startsWith("chat_")) return told(at, designTool(tool, input, designOf(at), kept.pages, who.id, now()))
    const talk = chat.chatTool(tool, input, who, at)
    return talk === undefined ? undefined : { value: talk, seq: next() }
  }

  const tool = (name: string, body: unknown, idem: string, headers: Headers, visitor: Visitor | undefined) => {
    if (visitor !== undefined) return share.visitorReply(name, body, visitor, (tool, input) => {
      const at = projectAt(visitor.project)
      return at === undefined ? undefined : told(at, designTool(tool, input, designOf(at), kept.pages, visitor.name, now(), "Visitor", visitor.guest))
    }, changed)
    const who = person()
    if (who === undefined) return json({ kind: "refused", why: { kind: "NotPermitted", needs: "a session" } }, 401)
    const supported = staff.tool(name, body, who, headers)
    if (supported !== undefined) return supported
    const replayed = kept.replies[idem]
    if (replayed !== undefined) return json(replayed)
    const reading = readTools.has(name)
    if (reading && refusedReads > 0) {
      refusedReads -= 1
      return json({ kind: "refused", why: { kind: "Rejected", event: name } })
    }
    if (!reading && (kept.suspended[who.id] ?? "") !== "" && !name.startsWith("identity_") && !name.startsWith("billing_")) return json({ kind: "refused", why: { kind: "NotPermitted", needs: "an account that is not paused" } }, 403)
    if (!reading) called.push(name)
    const done = perform(name, isRecord(body) ? body : {}, who)
    const reply = done === undefined ? { kind: "refused", why: { kind: "Rejected", event: name } } : { kind: "done", ...done }
    if (reading) return json(reply)
    kept.replies[idem] = reply
    changed()
    return json(reply)
  }

  const watching = (sub: string, who: Person, headers: Headers, signal: AbortSignal | undefined): Response | undefined => {
    const supported = staff.watched(sub, who, headers)
    if (supported !== undefined) return watch(sub, signal, supported)
    if (staff.supporting(who, headers, "")) return projectWatch(sub, kept.projects.filter((p) => staff.opened(who, headers, p.org)), who, signal, () => false)
    if (sub === `list:${who.id}:mine`) {
      const listening = watch(sub, signal)
      if (!options.setupByHand) for (const p of kept.projects) if (p.phase === "Provisioning") advanceSetup(p.project)
      return listening
    }
    if (sub === `list:${who.id}:spaces` || sub === `list:${who.org}:record`) return watch(sub, signal)
    if (kept.teams.some((t) => sub === `list:${t.org}:members` && (t.owners.includes(who.id) || t.members.includes(who.id)))) return watch(sub, signal)
    const first = billingFrame(sub, who) ?? identityFrame(sub, who)
    if (first !== undefined) return watch(sub, signal, first)
    if (sub === `list:${who.id}:shared`) return watch(sub, signal)
    const open = kept.projects.filter((p) => p.phase !== "Deleted" && share.roleOf(who, p) !== undefined)
    return projectWatch(sub, open, who, signal, (p) => p.org === who.org || share.roleOf(who, p) !== "Viewer")
  }

  const projectWatch = (sub: string, open: ReadonlyArray<TwinProject>, here: Person | Visitor, signal: AbortSignal | undefined, talks: (p: TwinProject) => boolean): Response | undefined => {
    const watched = open.find((p) => designSub(p) === sub)
    if (watched !== undefined) return watch(sub, signal, frameEvent(designOf(watched).seq))
    const building = open.map((p) => app.firstFrame(p, sub)).find((first) => first !== undefined)
    if (building !== undefined) return watch(sub, signal, building)
    const named = open.find((p) => projectSub(p, "projects", p.project) === sub)
    if (named !== undefined) return watch(sub, signal, projectFrame(named))
    if (open.some((p) => projectSub(p, "presence", "here") === sub)) {
      const { channel, first, leave } = share.arrive(sub, here)
      return watch(channel, signal, first, leave)
    }
    const talking = open.find((p) => chatSub(p) === sub && talks(p))
    return talking === undefined ? undefined : watch(sub, signal, frameEvent(next()))
  }

  const handle = async (url: URL, method: string, body: unknown, headers: Headers, signal: AbortSignal | undefined): Promise<Response> => {
    const path = url.pathname
    const who = person()
    if (path === "/auth/get-session") return json(who ? { user: { id: who.id, name: who.name, email: who.email }, session: { token: kept.here } } : null)
    if (path === "/auth/sign-in/magic-link" && method === "POST") {
      links.set(text(isRecord(body) ? body.email : ""), signInPaths(body))
      return json({ status: true })
    }
    if (path === "/auth/sign-in/social" && method === "POST") return social.start(body)
    if (path === "/auth/passkey/generate-authenticate-options") {
      return Object.values(kept.passkeys).some((keys) => keys.length > 0) ? json({ challenge: "Y2hhbGxlbmdl", rpId: "slop.localhost", allowCredentials: [] }) : json({ message: "There is no passkey on this device yet." }, 400)
    }
    if (path === "/auth/passkey/verify-authentication" && method === "POST") {
      const owner = passkeyOf(text(isRecord(body) && isRecord(body.response) ? body.response.id : ""))
      if (owner === undefined) return json({ message: "That passkey is not known here." }, 401)
      signIn(owner.email)
      passkeySignedIn(kept.here)
      return json({ session: { token: kept.here } })
    }
    if (path === "/auth/sign-out" && method === "POST") return signOut(who)
    const visitor = await share.visitorOf(headers)
    if (headers.has("x-review-link") && !visitor) return json({ error: "forbidden" }, 403)
    if (path.startsWith("/api/v1/tools/") && method === "POST") return tool(decodeURIComponent(path.slice("/api/v1/tools/".length)), body, headers.get("idempotency-key") ?? "", headers, visitor)
    if (visitor !== undefined && path === "/api/v1/watch") {
      const at = projectAt(visitor.project)
      return (at === undefined ? undefined : projectWatch(url.searchParams.get("sub") ?? "", [at], visitor, signal, () => false)) ?? json({ error: "forbidden" }, 403)
    }
    if (who === undefined) return json({ error: "unauthorized" }, 401)
    if (path === "/api/v1/support/questions" && method === "POST") return askSupport(who, headers, body)
    if (path === "/api/v1/gateway/prices") return json({ prices: [{ size: "Normal", inputNano: 2000, outputNano: 10000, discount: 90 }, { size: "High", inputNano: 8000, outputNano: 40000, discount: 75 }] })
    if (path === "/auth/passkey/generate-register-options") return passkeyOptions(who)
    if (method === "POST") return staff.posted(path, body, who, headers) ?? passkeyChange(path, body, who) ?? revoke(path, body, who) ?? json({ error: "not found" }, 404)
    const supported = staff.lists(url, who, headers)
    if (supported !== undefined) return supported
    if (path === "/api/v1/lists/mine") {
      const status = failing.shift()
      return status === undefined ? mineList(kept, who, url) : json({ error: "unavailable" }, status)
    }
    if (path === "/api/v1/watch") return watching(url.searchParams.get("sub") ?? "", who, headers, signal) ?? json({ error: "not found" }, 404)
    return lists(url, who) ?? share.lists(url, who) ?? json({ error: "not found" }, 404)
  }

  const puzzles: PageTwin["puzzles"] = new Map()
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "http://slop.localhost")
    const raw = typeof init?.body === "string" ? init.body : ""
    const body = raw ? parseJson(raw) : undefined
    const method = init?.method ?? "GET"
    const headers = new Headers(init?.headers)
    return humanCheckAt(options.turnstile, url.pathname, method, headers) ?? (await answerPage({ kept, pageAt: app.pageAt, granted: share.granted, isStaff: staff.isStaff, now, save, puzzles }, url, method, body, person(), headers)) ?? handle(url, method, body, headers, init?.signal ?? undefined)
  }

  return {
    fetch,
    finishProvider: social.finishProvider,
    openLink: (email, failure) => {
      const back = links.get(email)
      if (back === undefined) return undefined
      links.delete(email)
      if (failure) return withQuery(back.retry, { error: "EXPIRED_TOKEN" })
      signIn(email)
      return back.callback
    },
    projects: () => kept.projects,
    advanceSetup,
    tools: () => called,
    failNextList: (status) => void failing.push(status),
    failNextRead: () => void (refusedReads += 1),
    stripe: (url, picked) => domains.stripe(url) ?? stripe(url, picked),
    endSubscription: (email) => endSubscription(someone(email).id),
    recordUsage: (email, times) => recordUsage(someone(email).id, times),
    teams: () => kept.teams,
    ...peopleControls,
    ...app.controls,
    domainSeen: domains.domainSeen,
  }
}
