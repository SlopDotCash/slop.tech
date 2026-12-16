// spec/chat/index.md, "Story: Talk to one chat per project"

/** @throws {never} */
export function workflowScreen(config: string) {
  return `import { useEffect, useState } from "react"

type Route = { method: string, path: string }
type Form = Record<string, string>
type Entry = { id: number, owner: string, status: string, assignee: string | null, values: Form }
type Change = Route & { from: string, actor: string, button: string }
type Collection = { title: string, fields: { key: string, label: string }[], submit: string, empty: string, list: Route, create: Route, transitions: Change[] }
const raw = ${config}
const plan: Omit<typeof raw, "collections" | "leave"> & { collections: Collection[], leave: Route | null } = raw

async function list(collection: Collection) {
  const response = await fetch(collection.list.path)
  if (!response.ok) throw Error("List failed")
  const rows: unknown = await response.json()
  if (!Array.isArray(rows)) throw Error("No list")
  return rows.map((row): Entry => {
    if (!row || typeof row !== "object" || !Number.isSafeInteger(row.id) || typeof row.status !== "string" ||
        typeof row.owner !== "string" || (row.assignee !== null && typeof row.assignee !== "string")) throw Error("Invalid item")
    const values: Form = {}
    for (const { key } of collection.fields) {
      if (typeof row[key] !== "string") throw Error("Missing field")
      values[key] = row[key]
    }
    return { id: row.id, status: row.status, owner: row.owner, assignee: row.assignee, values }
  })
}

async function session(): Promise<string | null> {
  const response = await fetch(plan.session.path)
  if (response.status === 401) return null
  if (!response.ok) throw Error("Session failed")
  const member: unknown = await response.json()
  if (!member || typeof member !== "object" || !("name" in member) || typeof member.name !== "string") throw Error("Missing name")
  return member.name
}

function allowed(step: Change, row: Entry, user: string | null) {
  if (!user || row.status !== step.from) return false
  if (step.actor === "owner") return row.owner === user
  if (step.actor === "claim") return row.owner !== user && row.assignee === null
  return row.assignee === user
}

const button = "rounded-lg bg-stone-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-stone-700 focus-visible:outline-2 focus-visible:outline-orange-600 disabled:opacity-40"
const input = "block w-full min-w-0 rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-base font-normal focus:outline-2 focus:outline-orange-600"
const link = "text-sm font-medium text-stone-600 underline-offset-4 hover:underline disabled:opacity-40"

export default function App() {
  const [member, setMember] = useState<string | null>(null)
  const [name, setName] = useState("")
  const [drafts, setDrafts] = useState<Record<number, Form>>({})
  const [items, setItems] = useState<Entry[][]>([])
  const [busy, setBusy] = useState(true)
  const [stale, setStale] = useState(false)
  const [error, setError] = useState("")

  async function read(signal?: AbortSignal, notice = "") {
    try {
      const [user, lists] = await Promise.all([session(), Promise.all(plan.collections.map(list))])
      if (signal?.aborted) return
      setMember(user)
      setItems(lists)
      setStale(false)
      setError(notice)
    } catch {
      if (signal?.aborted) return
      setStale(true)
      setError("Couldn’t get the latest changes. Refresh to try again.")
    } finally {
      if (!signal?.aborted) setBusy(false)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    void read(controller.signal)
    return () => controller.abort()
  }, [])

  async function save(route: Route, body?: Form, index?: number) {
    if (busy || stale) return
    setBusy(true)
    setError("")
    try {
      const response = await fetch(route.path, { method: route.method,
        ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) })
      if (!response.ok) {
        if (route === plan.join && response.status === 409) setError("That name is taken. Try another.")
        else if (response.status === 400) setError("Check the fields and try again.")
        else if (response.status === 401 || response.status === 403 || response.status === 404 || response.status === 409) {
          await read(undefined, response.status === 401 ? "Join again to continue." : "This changed. You’re seeing the latest version.")
        } else setError("Couldn’t save. Please try again.")
        return
      }
      if (route === plan.join) setName(current => current.trim() === body?.[plan.nameField] ? "" : current)
      if (route === plan.leave) { setDrafts({}); setName(""); setMember(null) }
      if (index !== undefined && body) setDrafts(all => {
        const current = all[index] ?? {}
        if (!Object.keys(body).every(key => current[key]?.trim() === body[key])) return all
        return { ...all, [index]: {} }
      })
      await read()
    } catch {
      setError("Check your connection and try again.")
    } finally {
      setBusy(false)
    }
  }

  const leave = plan.leave
  return <main className="min-h-screen bg-[#f7f6f2] px-5 pb-24 pt-10 text-stone-950 [overflow-wrap:anywhere] sm:px-8 sm:pt-20">
    <div className="mx-auto max-w-2xl">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">{plan.title}</h1>
        <div className="flex flex-wrap items-center gap-4">
          {member && <strong data-account="" className="text-sm">{member}</strong>}
          {member && leave && <button id="leave" className={link} disabled={busy || stale} onClick={() => void save(leave)}>{plan.leaveButton}</button>}
          <button className={link} disabled={busy} onClick={() => { setBusy(true); void read() }}>Refresh</button>
        </div>
      </header>
      {!member && <form className="mt-9 flex flex-wrap items-end gap-3" onSubmit={event => {
        event.preventDefault()
        if (name.trim()) void save(plan.join, { [plan.nameField]: name.trim() })
      }}>
        <label className="grid min-w-0 flex-1 basis-48 gap-2 text-sm font-semibold">{plan.nameLabel}
          <input id="join" className={input} value={name} required maxLength={80} autoComplete="nickname" onChange={event => setName(event.target.value)} />
        </label>
        <button id="join-button" disabled={!name.trim() || busy || stale} className={button}>{plan.joinButton}</button>
      </form>}
      {error && <p role="alert" className="mt-4 text-sm text-red-800">{error}</p>}
      {busy && <p role="status" className="mt-4 text-sm text-stone-500">{items.length ? "Updating…" : "Loading…"}</p>}
      {plan.collections.map((collection, i) => {
        const draft = drafts[i] ?? {}
        const ready = collection.fields.every(({key}) => draft[key]?.trim())
        const rows = items[i] ?? []
        return <section data-list={i} key={collection.list.path} className="mt-10">
          {collection.title !== plan.title && <h2 className="mb-4 text-xl font-semibold tracking-tight">{collection.title}</h2>}
          {member && <form className="mb-6 grid gap-3 rounded-2xl border border-stone-200 bg-white p-5" onSubmit={event => {
            event.preventDefault()
            if (ready) void save(collection.create, Object.fromEntries(collection.fields.map(({ key }) => [key, draft[key].trim()])), i)
          }}>
            {collection.fields.map(({ key, label }, j) => <label className="grid min-w-0 gap-2 text-sm font-semibold" key={key}>
              {label}
              <input className={input} id={"field-" + i + "-" + j} required value={draft[key] ?? ""} maxLength={500}
                onChange={event => {
                  const value = event.currentTarget.value
                  setDrafts(all => ({ ...all, [i]: { ...all[i], [key]: value } }))
                }} />
            </label>)}
            <button id={"save-" + i} className={button + " justify-self-end"} disabled={!ready || busy || stale}>{collection.submit}</button>
          </form>}
          {!busy && !stale && !rows.length && <p className="py-6 text-stone-500">{collection.empty}</p>}
          <ul className="divide-y divide-stone-300 border-t border-stone-300">
            {rows.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-4 py-5">
              <div className="grid min-w-0 flex-1 basis-56 gap-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone-600">
                  <span data-status="" className="rounded-md bg-orange-100 px-2 py-1 text-xs font-medium text-orange-950">{row.status}</span>
                  <span>By <span data-owner="">{row.owner}</span></span>
                  {row.assignee && <span>Assigned to <span data-assignee="">{row.assignee}</span></span>}
                </div>
                {collection.fields.map(({key, label}, j) => j === 0
                  ? <h3 key={key} className="text-lg font-semibold leading-snug">{row.values[key]}</h3>
                  : <p key={key} className="text-sm"><span className="text-stone-500">{label}</span> {row.values[key]}</p>)}
              </div>
              {collection.transitions.map((step, j) => allowed(step, row, member) &&
                <button data-step={j} className={button} key={step.path + step.method} disabled={busy || stale}
                  onClick={() => void save({ method: step.method, path: step.path.replace(/:[A-Za-z]\\w*/, String(row.id)) })}>{step.button}</button>)}
            </li>)}
          </ul>
        </section>
      })}
    </div>
  </main>
}
`
}
