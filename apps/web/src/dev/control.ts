// spec/web/index.md, "Story: Find and manage my projects"; spec/identity/index.md, "Story: Sign in and stay signed in"; spec/design/index.md, "Story: Reach the design from the web"; spec/web/index.md, "Story: Choose a plan and know what is left"; spec/web/index.md, "Story: Work with my teams"; spec/web/index.md, "Story: Choose what I see"; spec/billing/index.md, "Story: Choose a plan"; spec/identity/index.md, "Story: Work as a team"
import { cellName, ids } from "@vc/kit"
import { type AccountKept, frameEvent, isRecord, json, makeBillingTwin, makePeopleTwin, type Person, type Team, text } from "./accountTwin.ts"
import { type Done, designTool, freshDesign, landTurn, reads, type TwinDesign } from "./designTwin.vibe"
import { parseJson } from "../shell/browser.ts"

export type TwinPhase = "Provisioning" | "Active" | "Deleted"

export interface TwinProject {
  readonly org: string
  readonly project: string
  readonly name: string
  readonly phase: TwinPhase
  readonly changedAt: number
  readonly prompt?: string
}

interface Kept extends AccountKept {
  projects: Array<TwinProject>
  replies: Record<string, unknown>
  designs: Record<string, TwinDesign>
  pages: Record<string, string>
}

export interface ControlTwin {
  readonly fetch: typeof globalThis.fetch
  readonly openLink: (email: string) => string | undefined
  readonly projects: () => ReadonlyArray<TwinProject>
  readonly tools: () => ReadonlyArray<string>
  readonly failNextList: (status: number) => void
  readonly failNextRead: () => void
  readonly land: (project: string, turn: unknown) => void
  readonly stripe: (url: string) => string
  readonly signInElsewhere: (email: string, userAgent: string) => void
  readonly staffRead: (email: string, what: string, about: string, times?: number) => void
  readonly passkey: (email: string, id: string) => void
  readonly published: (email: string, times: number) => void
  readonly teams: () => ReadonlyArray<Team>
}

export interface ControlTwinOptions {
  readonly storage?: Storage
  readonly now?: () => number
  readonly firstTurn?: (prompt: string) => unknown
}

const storageKey = "slop.control-twin"

const restore = (storage: Storage | undefined): Kept => {
  const raw = storage?.getItem(storageKey)
  const parsed = raw ? parseJson(raw) : undefined
  const fresh: Kept = { person: undefined, people: [], signedIn: false, here: "", projects: [], replies: {}, designs: {}, pages: {}, teams: [], accounts: {}, advanced: {}, devices: {}, record: {}, passkeys: {}, passkeyAt: {} }
  return isRecord(parsed) ? { ...fresh, ...(parsed as unknown as Partial<Kept>) } : fresh
}

const readTools = new Set([...reads, "billing_readAccount"])

export function makeControlTwin(options: ControlTwinOptions = {}): ControlTwin {
  const now = options.now ?? (() => Date.now())
  const kept = restore(options.storage)
  const links = new Map<string, string>()
  const watchers = new Map<string, Set<ReadableStreamDefaultController<Uint8Array>>>()
  const called: Array<string> = []
  const failing: Array<number> = []
  let refusedReads = 0
  const encoder = new TextEncoder()

  const save = () => options.storage?.setItem(storageKey, JSON.stringify(kept))

  let seq = 0
  const next = () => (seq += 1)
  const tell = (sub: string, text: string) => {
    const event = encoder.encode(text)
    for (const watcher of [...(watchers.get(sub) ?? [])]) watcher.enqueue(event)
  }

  const clock = { now, next, save, tell }
  const { billingTool, stripe, billingFrame } = makeBillingTwin(kept, clock)
  const { someone, addDevice, teamTool, lists, revoke, identityFrame, passkeyOptions, passkeyOf, passkeyChange, passkeySignedIn } = makePeopleTwin(kept, clock)

  const signIn = (email: string) => {
    const who = someone(email)
    kept.person = who
    kept.signedIn = true
    kept.here = addDevice(who, typeof navigator === "undefined" ? "" : navigator.userAgent)
    save()
  }

  const changed = () => {
    save()
    const who = kept.person
    if (who !== undefined) tell(`list:${who.id}:mine`, `event: list_invalidated\ndata: ${JSON.stringify({ kind: "mine", updatedAt: now() })}\n\n`)
  }

  const designSub = (p: TwinProject) => `${cellName({ kind: "project", org: p.org as never, project: p.project as never })}/design/design`

  const designOf = (p: TwinProject) => (kept.designs[p.project] ??= freshDesign(now()))

  const told = (p: TwinProject, done: Done | undefined) => {
    if (done !== undefined && done.seq > 0) tell(designSub(p), frameEvent(done.seq))
    return done
  }

  const landIn = (p: TwinProject, turn: unknown) => told(p, landTurn(designOf(p), kept.pages, turn, now()))

  const person = () => (kept.signedIn ? kept.person : undefined)

  const setUp = () => {
    if (!kept.projects.some((p) => p.phase === "Provisioning")) return
    kept.projects = kept.projects.map((p) => (p.phase === "Provisioning" ? { ...p, phase: "Active", changedAt: now() } : p))
    changed()
  }

  const update = (project: string, from: TwinPhase, change: (p: TwinProject) => TwinProject) => {
    const at = kept.projects.findIndex((p) => p.project === project && p.phase === from)
    if (at < 0) return false
    kept.projects[at] = change(kept.projects[at])
    return true
  }

  const projectTool = (tool: string, input: Record<string, unknown>, who: Person): boolean => {
    const project = text(input.project)
    if (tool === "projects_create") {
      if (kept.projects.some((p) => p.project === project) || ids.parse("ProjectId", project) === undefined) return false
      const prompt = text(input.prompt)
      const made: TwinProject = { org: who.org, project, name: text(input.name) || "Untitled", phase: "Provisioning", changedAt: now(), ...(prompt ? { prompt } : {}) }
      kept.projects.push(made)
      const first = prompt ? options.firstTurn?.(prompt) : undefined
      if (first !== undefined) landIn(made, first)
      return true
    }
    if (tool === "projects_rename") return text(input.newName) !== "" && update(project, "Active", (p) => ({ ...p, name: text(input.newName), changedAt: now() }))
    if (tool === "projects_remove") return update(project, "Active", (p) => ({ ...p, phase: "Deleted", changedAt: now() }))
    if (tool === "projects_restore") return update(project, "Deleted", (p) => ({ ...p, phase: "Active", changedAt: now() }))
    return false
  }

  const duplicate = (input: Record<string, unknown>, who: Person): Done | undefined => {
    const from = kept.projects.find((p) => p.project === text(input.project) && p.org === who.org && p.phase === "Active")
    if (from === undefined) return undefined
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
    if (text(input.org) !== who.org) return undefined
    if (tool === "projects_duplicate") return duplicate(input, who)
    if (!tool.startsWith("design_")) return projectTool(tool, input, who) ? { value: null, seq: called.length } : undefined
    const open = kept.projects.find((p) => p.project === text(input.project) && p.org === who.org && p.phase !== "Deleted")
    return open === undefined ? undefined : told(open, designTool(tool, input, designOf(open), kept.pages, who.id, now()))
  }

  const tool = (name: string, body: unknown, idem: string) => {
    const who = person()
    if (who === undefined) return json({ kind: "refused", why: { kind: "NotPermitted", needs: "a session" } }, 401)
    const replayed = kept.replies[idem]
    if (replayed !== undefined) return json(replayed)
    const reading = readTools.has(name)
    if (reading && refusedReads > 0) {
      refusedReads -= 1
      return json({ kind: "refused", why: { kind: "Rejected", event: name } })
    }
    if (!reading) called.push(name)
    const done = perform(name, isRecord(body) ? body : {}, who)
    const reply = done === undefined ? { kind: "refused", why: { kind: "Rejected", event: name } } : { kind: "done", ...done }
    if (reading) return json(reply)
    kept.replies[idem] = reply
    changed()
    return json(reply)
  }

  const watch = (sub: string, signal: AbortSignal | undefined, first?: string) => {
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
          controller.close()
        })
      },
      cancel: () => {
        if (mine) listening.delete(mine)
      },
    })
    return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } })
  }

  const watching = (sub: string, who: Person, signal: AbortSignal | undefined): Response | undefined => {
    if (sub === `list:${who.id}:mine` || sub === `list:${who.id}:spaces` || sub === `list:${who.org}:record`) return watch(sub, signal)
    if (kept.teams.some((t) => sub === `list:${t.org}:members` && (t.owners.includes(who.id) || t.members.includes(who.id)))) return watch(sub, signal)
    const first = billingFrame(sub, who) ?? identityFrame(sub, who)
    if (first !== undefined) return watch(sub, signal, first)
    const watched = kept.projects.find((p) => p.org === who.org && p.phase !== "Deleted" && designSub(p) === sub)
    return watched === undefined ? undefined : watch(sub, signal, frameEvent(designOf(watched).seq))
  }

  const handle = (url: URL, method: string, body: unknown, headers: Headers, signal: AbortSignal | undefined): Response => {
    const path = url.pathname
    const who = person()
    if (path === "/auth/get-session") return json(who ? { user: { id: who.id, name: who.name, email: who.email }, session: { token: kept.here } } : null)
    if (path === "/auth/sign-in/magic-link" && method === "POST") {
      links.set(text(isRecord(body) ? body.email : ""), text(isRecord(body) ? body.callbackURL : "") || "/projects")
      return json({ status: true })
    }
    if (path === "/auth/sign-in/social" && method === "POST") {
      signIn(`${text(isRecord(body) ? body.provider : "someone")}@example.com`)
      return json({ url: text(isRecord(body) ? body.callbackURL : "/projects"), redirect: true })
    }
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
    if (path === "/auth/sign-out" && method === "POST") {
      if (who !== undefined) kept.devices[who.id] = (kept.devices[who.id] ?? []).filter((d) => d.token !== kept.here)
      kept.signedIn = false
      save()
      return json({ success: true })
    }
    if (path.startsWith("/api/v1/tools/") && method === "POST") return tool(decodeURIComponent(path.slice("/api/v1/tools/".length)), body, headers.get("idempotency-key") ?? "")
    if (who === undefined) return json({ error: "unauthorized" }, 401)
    if (path === "/auth/passkey/generate-register-options") return passkeyOptions(who)
    if (method === "POST") return passkeyChange(path, body, who) ?? revoke(path, body, who) ?? json({ error: "not found" }, 404)
    if (path === "/api/v1/lists/mine") {
      const status = failing.shift()
      if (status !== undefined) return json({ error: "unavailable" }, status)
      const one = url.searchParams.get("project")
      const items = kept.projects.filter((p) => p.org === who.org && (one === null || p.project === one)).toSorted((a, b) => b.changedAt - a.changedAt)
      const listed = json({ kind: "mine", person: who.id, items: items.map((p) => ({ org: p.org, project: p.project, name: p.name, changedAt: p.changedAt, state: p.phase, access: "Owner" })), limit: 200, offset: 0 })
      setUp()
      return listed
    }
    if (path === "/api/v1/watch") return watching(url.searchParams.get("sub") ?? "", who, signal) ?? json({ error: "not found" }, 404)
    return lists(url, who) ?? json({ error: "not found" }, 404)
  }

  const fetch: typeof globalThis.fetch = (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "http://slop.localhost")
    const raw = typeof init?.body === "string" ? init.body : ""
    const body = raw ? parseJson(raw) : undefined
    return Promise.resolve(handle(url, init?.method ?? "GET", body, new Headers(init?.headers), init?.signal ?? undefined))
  }

  return {
    fetch,
    openLink: (email) => {
      const back = links.get(email)
      if (back === undefined) return undefined
      links.delete(email)
      signIn(email)
      return back
    },
    projects: () => kept.projects,
    tools: () => called,
    failNextList: (status) => {
      failing.push(status)
    },
    failNextRead: () => {
      refusedReads += 1
    },
    land: (project, change) => {
      const p = kept.projects.find((each) => each.project === project)
      if (p !== undefined) landIn(p, change)
      save()
    },
    stripe,
    signInElsewhere: (email, userAgent) => {
      addDevice(someone(email), userAgent)
      save()
    },
    staffRead: (email, what, about, times = 1) => {
      const p = someone(email)
      const at = now()
      kept.record[p.id] = [...(kept.record[p.id] ?? []), ...Array.from({ length: times }, (_, n) => ({ entry: ids.make("IdemKey"), area: "Staff" as const, who: `staff:${ids.make("PersonId")}`, what, about, at: at + n }))]
      save()
      tell(`list:${p.org}:record`, `event: list_invalidated\ndata: ${JSON.stringify({ kind: "record", updatedAt: now() })}\n\n`)
    },
    published: (email, times) => {
      const p = someone(email)
      const at = now()
      kept.record[p.id] = [...(kept.record[p.id] ?? []), ...Array.from({ length: times }, (_, n) => ({ entry: ids.make("IdemKey"), area: "Publishing" as const, who: `person:${p.id}`, what: "publish", about: "shop", at: at + n + 1 }))]
      save()
      tell(`list:${p.org}:record`, `event: list_invalidated\ndata: ${JSON.stringify({ kind: "record", updatedAt: now() })}\n\n`)
    },
    passkey: (email, id) => {
      const p = someone(email)
      kept.passkeys[p.id] = [...(kept.passkeys[p.id] ?? []), { id, createdAt: now() }]
      save()
    },
    teams: () => kept.teams,
  }
}
