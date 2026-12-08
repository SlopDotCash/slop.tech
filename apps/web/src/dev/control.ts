// spec/web/index.md, "Story: Find and manage my projects"; spec/identity/index.md, "Story: Sign in and stay signed in"; spec/design/index.md, "Story: Reach the design from the web"
import { cellName, ids, spaceOf } from "@vc/kit"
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

interface Person {
  readonly id: string
  readonly name: string
  readonly email: string
  readonly org: string
}

interface Kept {
  person: Person | undefined
  signedIn: boolean
  projects: Array<TwinProject>
  replies: Record<string, unknown>
  designs: Record<string, TwinDesign>
  pages: Record<string, string>
}

export interface ControlTwin {
  readonly fetch: typeof globalThis.fetch
  readonly openLink: (email: string) => void
  readonly projects: () => ReadonlyArray<TwinProject>
  readonly tools: () => ReadonlyArray<string>
  readonly failNextList: (status: number) => void
  readonly land: (project: string, turn: unknown) => void
}

export interface ControlTwinOptions {
  readonly storage?: Storage
  readonly now?: () => number
  readonly firstTurn?: (prompt: string) => unknown
}

const storageKey = "slop.control-twin"

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

const text = (value: unknown) => (typeof value === "string" ? value : "")

const nameOf = (email: string) => {
  const local = email.split("@")[0] ?? email
  return local.charAt(0).toUpperCase() + local.slice(1)
}

const restore = (storage: Storage | undefined): Kept => {
  const raw = storage?.getItem(storageKey)
  const parsed = raw ? parseJson(raw) : undefined
  const fresh: Kept = { person: undefined, signedIn: false, projects: [], replies: {}, designs: {}, pages: {} }
  return isRecord(parsed) ? { ...fresh, ...(parsed as unknown as Partial<Kept>) } : fresh
}

const frameEvent = (seq: number) => `event: frame\ndata: ${JSON.stringify({ frame: { seq, state: {} } })}\n\n`

export function makeControlTwin(options: ControlTwinOptions = {}): ControlTwin {
  const now = options.now ?? (() => Date.now())
  const kept = restore(options.storage)
  const links = new Set<string>()
  const watchers = new Map<string, Set<ReadableStreamDefaultController<Uint8Array>>>()
  const called: Array<string> = []
  const failing: Array<number> = []
  const encoder = new TextEncoder()

  const save = () => options.storage?.setItem(storageKey, JSON.stringify(kept))

  const signIn = (email: string) => {
    const id = ids.make("PersonId")
    kept.person = kept.person?.email === email ? kept.person : { id, name: nameOf(email), email, org: spaceOf(id) }
    kept.signedIn = true
    save()
  }

  const tell = (sub: string, text: string) => {
    const event = encoder.encode(text)
    for (const watcher of [...(watchers.get(sub) ?? [])]) watcher.enqueue(event)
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

  const perform = (tool: string, input: Record<string, unknown>, who: Person): Done | undefined => {
    if (text(input.org) !== who.org) return undefined
    if (!tool.startsWith("design_")) return projectTool(tool, input, who) ? { value: null, seq: called.length } : undefined
    const open = kept.projects.find((p) => p.project === text(input.project) && p.org === who.org && p.phase !== "Deleted")
    return open === undefined ? undefined : told(open, designTool(tool, input, designOf(open), kept.pages, who.id, now()))
  }

  const tool = (name: string, body: unknown, idem: string) => {
    const who = person()
    if (who === undefined) return json({ kind: "refused", why: { kind: "NotPermitted", needs: "a session" } }, 401)
    const replayed = kept.replies[idem]
    if (replayed !== undefined) return json(replayed)
    const reading = reads.has(name)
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

  const handle = (url: URL, method: string, body: unknown, headers: Headers, signal: AbortSignal | undefined): Response => {
    const path = url.pathname
    const who = person()
    if (path === "/auth/get-session") return json(who ? { user: { id: who.id, name: who.name, email: who.email }, session: {} } : null)
    if (path === "/auth/sign-in/magic-link" && method === "POST") {
      links.add(text(isRecord(body) ? body.email : ""))
      return json({ status: true })
    }
    if (path === "/auth/sign-in/social" && method === "POST") {
      signIn(`${text(isRecord(body) ? body.provider : "someone")}@example.com`)
      return json({ url: text(isRecord(body) ? body.callbackURL : "/projects"), redirect: true })
    }
    if (path === "/auth/passkey/generate-authenticate-options") return json({ message: "There is no passkey on this device yet." }, 400)
    if (path === "/auth/sign-out" && method === "POST") {
      kept.signedIn = false
      save()
      return json({ success: true })
    }
    if (path.startsWith("/api/v1/tools/") && method === "POST") return tool(decodeURIComponent(path.slice("/api/v1/tools/".length)), body, headers.get("idempotency-key") ?? "")
    if (who === undefined) return json({ error: "unauthorized" }, 401)
    if (path === "/api/v1/lists/spaces") return json({ kind: "spaces", person: who.id, items: [{ org: who.org, space: "Own", name: "", watched: "Owner", phase: "Active", suspended: false }], limit: 50, offset: 0 })
    if (path === "/api/v1/lists/mine") {
      const status = failing.shift()
      if (status !== undefined) return json({ error: "unavailable" }, status)
      const one = url.searchParams.get("project")
      const items = kept.projects.filter((p) => p.org === who.org && (one === null || p.project === one)).toSorted((a, b) => b.changedAt - a.changedAt)
      const listed = json({ kind: "mine", person: who.id, items: items.map((p) => ({ org: p.org, project: p.project, name: p.name, changedAt: p.changedAt, state: p.phase, access: "Owner" })), limit: 200, offset: 0 })
      setUp()
      return listed
    }
    const sub = url.searchParams.get("sub") ?? ""
    if (path === "/api/v1/watch" && sub === `list:${who.id}:mine`) return watch(sub, signal)
    const watched = kept.projects.find((p) => p.org === who.org && p.phase !== "Deleted" && designSub(p) === sub)
    if (path === "/api/v1/watch" && watched !== undefined) return watch(sub, signal, frameEvent(designOf(watched).seq))
    return json({ error: "not found" }, 404)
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
      if (links.delete(email)) signIn(email)
    },
    projects: () => kept.projects,
    tools: () => called,
    failNextList: (status) => {
      failing.push(status)
    },
    land: (project, change) => {
      const p = kept.projects.find((each) => each.project === project)
      if (p !== undefined) landIn(p, change)
      save()
    },
  }
}
