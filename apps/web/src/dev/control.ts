// spec/web/index.md, "Story: Find and manage my projects"; spec/identity/index.md, "Story: Sign in and stay signed in"
import { ids } from "@vc/kit"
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
}

export interface ControlTwin {
  readonly fetch: typeof globalThis.fetch
  readonly openLink: (email: string) => void
  readonly projects: () => ReadonlyArray<TwinProject>
  readonly tools: () => ReadonlyArray<string>
  readonly failNextList: (status: number) => void
}

export interface ControlTwinOptions {
  readonly storage?: Storage
  readonly now?: () => number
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
  return isRecord(parsed) ? (parsed as unknown as Kept) : { person: undefined, signedIn: false, projects: [], replies: {} }
}

export function makeControlTwin(options: ControlTwinOptions = {}): ControlTwin {
  const now = options.now ?? (() => Date.now())
  const kept = restore(options.storage)
  const links = new Set<string>()
  const watchers = new Set<ReadableStreamDefaultController<Uint8Array>>()
  const called: Array<string> = []
  const failing: Array<number> = []
  const encoder = new TextEncoder()

  const save = () => options.storage?.setItem(storageKey, JSON.stringify(kept))

  const signIn = (email: string) => {
    kept.person = kept.person?.email === email ? kept.person : { id: ids.make("PersonId"), name: nameOf(email), email, org: ids.make("OrgId") }
    kept.signedIn = true
    save()
  }

  const changed = () => {
    save()
    const event = encoder.encode(`event: list_invalidated\ndata: ${JSON.stringify({ kind: "mine", updatedAt: now() })}\n\n`)
    for (const watcher of [...watchers]) watcher.enqueue(event)
  }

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

  const perform = (tool: string, input: Record<string, unknown>, who: Person): boolean => {
    const project = text(input.project)
    if (text(input.org) !== who.org) return false
    if (tool === "projects_create") {
      if (kept.projects.some((p) => p.project === project) || ids.parse("ProjectId", project) === undefined) return false
      const prompt = text(input.prompt)
      kept.projects.push({ org: who.org, project, name: text(input.name) || "Untitled", phase: "Provisioning", changedAt: now(), ...(prompt ? { prompt } : {}) })
      return true
    }
    if (tool === "projects_rename") return text(input.newName) !== "" && update(project, "Active", (p) => ({ ...p, name: text(input.newName), changedAt: now() }))
    if (tool === "projects_remove") return update(project, "Active", (p) => ({ ...p, phase: "Deleted", changedAt: now() }))
    if (tool === "projects_restore") return update(project, "Deleted", (p) => ({ ...p, phase: "Active", changedAt: now() }))
    return false
  }

  const tool = (name: string, body: unknown, idem: string) => {
    const who = person()
    if (who === undefined) return json({ kind: "refused", why: { kind: "NotPermitted", needs: "a session" } }, 401)
    const replayed = kept.replies[idem]
    if (replayed !== undefined) return json(replayed)
    called.push(name)
    const reply = perform(name, isRecord(body) ? body : {}, who) ? { kind: "done", value: null, seq: called.length } : { kind: "refused", why: { kind: "Rejected", event: name } }
    kept.replies[idem] = reply
    changed()
    return json(reply)
  }

  const watch = (signal: AbortSignal | undefined) => {
    let mine: ReadableStreamDefaultController<Uint8Array> | undefined
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        mine = controller
        watchers.add(controller)
        signal?.addEventListener("abort", () => {
          watchers.delete(controller)
          controller.close()
        })
      },
      cancel: () => {
        if (mine) watchers.delete(mine)
      },
    })
    return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } })
  }

  const handle = (url: URL, method: string, body: unknown, headers: Headers, signal: AbortSignal | undefined): Response => {
    const path = url.pathname
    const who = person()
    if (path === "/auth/get-session") return json(who ? { user: { id: who.id, name: who.name, email: who.email }, session: {} } : null)
    if (path === "/auth/organization/list") return json(who ? [{ id: who.org, name: `${who.name}'s projects` }] : [])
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
    if (path === "/api/v1/lists/mine") {
      const status = failing.shift()
      if (status !== undefined) return json({ error: "unavailable" }, status)
      const one = url.searchParams.get("project")
      const items = kept.projects.filter((p) => p.org === who.org && (one === null || p.project === one)).toSorted((a, b) => b.changedAt - a.changedAt)
      const listed = json({ kind: "mine", person: who.id, items: items.map((p) => ({ org: p.org, project: p.project, name: p.name, changedAt: p.changedAt, state: p.phase, access: "Owner" })), limit: 200, offset: 0 })
      setUp()
      return listed
    }
    if (path === "/api/v1/watch" && url.searchParams.get("sub") === `list:${who.id}:mine`) return watch(signal)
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
  }
}
