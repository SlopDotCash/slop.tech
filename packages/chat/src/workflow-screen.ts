// spec/chat/index.md, "Story: Talk to one chat per project"
import { sessionView } from "./session-view.ts"

const entryTypes = `type Reply = { id: number, author: string, text: string }
type Actions = {
  reply: (Route & { maximum?: number }) | null, mark: Route | null, remove: Route | null,
  replyLabel?: string, replyButton?: string, markButton?: string, countLabel?: string, undoButton?: string
}
`
const entryRows = `    const replies = plan.links.reply ? row.replies : []
    const count = plan.links.mark ? row.count : 0
    const marked = plan.links.mark ? row.marked : false
    if (!Array.isArray(replies) || !replies.every(reply => reply && Number.isSafeInteger(reply.id) &&
        typeof reply.author === "string" && typeof reply.text === "string") ||
        !Number.isSafeInteger(count) || count < 0 || typeof marked !== "boolean") throw Error("Invalid replies or total")
`
const entryControl = `function Responses({ row, member, locked, save }: {
  row: Entry, member: string | null, locked: boolean, save: (route: Route, body?: Form) => Promise<boolean | undefined>
}) {
  const [draft, setDraft] = useState("")
  const actions = plan.links
  const remaining = left(draft, actions.reply?.maximum)
  const change = row.marked ? actions.remove : actions.mark
  const target = (route: Route) => ({ method: route.method, path: route.path.replace(":id", String(row.id)) })
  async function reply() {
    const text = draft.trim()
    if (text && (remaining ?? 0) >= 0 && actions.reply && await save(target(actions.reply), { text })) {
      setDraft(current => current === draft ? "" : current)
    }
  }
  const count = <strong data-count="" aria-live="polite" className="tabular-nums text-stone-950">{row.count}</strong>
  return <div className="flex w-full min-w-0 flex-wrap items-center gap-3">
    {actions.mark && (member ? (
      <button type="button" data-mark="" aria-pressed={row.marked}
        className={link + " inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border border-stone-300 px-3 aria-pressed:border-orange-800 aria-pressed:bg-orange-50 aria-pressed:text-orange-900"}
        disabled={locked || !change} onClick={() => { if (change) void save(target(change)) }}>
        <span className="min-w-0">{row.marked && actions.remove ? actions.undoButton : actions.markButton}</span>
        <span className="sr-only">{actions.countLabel}</span>{count}
      </button>
    ) : <span className="text-sm text-stone-600">{actions.countLabel} {count}</span>)}
    {!!row.replies.length && <ol className="order-first grid w-full gap-2 border-l-2 border-stone-200 pl-4">
      {row.replies.map(item => <li data-reply="" key={item.id} className="text-sm leading-6">
        <strong>{item.author}</strong> <span className="whitespace-pre-wrap">{item.text}</span>
      </li>)}
    </ol>}
    {member && actions.reply && <form className="flex min-w-0 flex-1 basis-52 flex-wrap items-center gap-x-2 gap-y-1" onSubmit={event => {
      event.preventDefault()
      void reply()
    }}>
      <input data-response="" aria-label={actions.replyLabel} placeholder={actions.replyLabel === actions.replyButton ? "Write a reply…" : actions.replyLabel} required maxLength={remaining === undefined ? 500 : undefined}
        aria-invalid={(remaining ?? 0) < 0}
        className={input + " flex-1 basis-32"} value={draft} onChange={event => setDraft(event.target.value)} />
      <Counter remaining={remaining} />
      <button data-respond="" disabled={locked || !draft.trim() || (remaining ?? 0) < 0} className={link + " min-h-11 px-2"}>{actions.replyButton}</button>
    </form>}
  </div>
}

`

const totals = (live: boolean) => `type Total = { name: string, total: number }

async function summary(route: Route, tag: string${live ? ", signal?: AbortSignal" : ""}): Promise<Total[]> {
  const response = await fetch(route.path, { ${live ? 'signal, cache: "no-store", ' : ""}headers: { "If-Match": tag } })
${live ? "  if (response.status === 412) throw response\n" : ""}  if (!response.ok) throw Error("Could not read totals")
  const rows: unknown = await response.json()
  if (!Array.isArray(rows) || !rows.every(row => row && typeof row.name === "string" && Number.isSafeInteger(row.total))) {
    throw Error("Invalid totals")
  }
  return rows
}

function numericField(value: unknown, range: number[]) {
  if (!Number.isSafeInteger(value) || !within(String(value), range)) throw Error("Invalid number")
  return String(value)
}

function within(value: string, range?: number[]) {
  return !range || (Number.isSafeInteger(Number(value)) && Number(value) >= range[0] && Number(value) <= range[1])
}

`

const rankings = `          {plan.reports.map((report, j) => report.source === collection.list.path &&
            <section key={report.read.path} aria-labelledby={"report-" + j} data-report={j} className="mb-6 rounded-xl bg-stone-200/60 px-5 py-4">
              <header className="mb-1 flex items-baseline justify-between gap-3">
                <h3 id={"report-" + j} className="font-semibold tracking-tight">{report.title}</h3>
                <span className="text-right text-xs font-medium text-stone-600">{report.label}</span>
              </header>
              {totals[j]?.length ? <ol className="max-h-64 divide-y divide-stone-300 overflow-y-auto">
                {totals[j].map(({ name, total }, rank) => (
                  <li key={name} className="flex items-baseline gap-3 py-2 text-sm">
                    <span className="tabular-nums text-stone-600">{rank + 1}</span>
                    <span className="min-w-0 flex-1 font-medium" data-name="">{name}</span>
                    <strong className="tabular-nums" data-total="">{total}</strong>
                  </li>
                ))}
              </ol> : !busy && !stale && <p className="text-sm text-stone-600">No results yet.</p>}
            </section>)}
`

const removeButton = `              {member === row.owner && collection.removal &&
                <button type="button" data-remove="" className={link + " min-h-11 px-2 hover:text-red-800"} disabled={busy || stale}
                  onClick={() => { if (collection.removal) void save({ method: collection.removal.method, path: collection.removal.path.replace(":id", String(row.id)) }) }}>
                  Remove<span className="sr-only"> {row.values[collection.fields[0].key]}</span>
                </button>}
`

const stepControl = `function NextStep({ step, index, disabled, submit }: {
  step: Change, index: number, disabled: boolean, submit: (body?: Form) => void
}) {
  const [note, setNote] = useState("")
  if (!step.note) return <button data-step={index} className={button + " min-h-11 max-w-full"} disabled={disabled} onClick={() => submit()}>{step.button}</button>
  return <form className="grid w-full min-w-0 gap-3 sm:flex sm:items-end" onSubmit={event => {
    event.preventDefault()
    if (!disabled && note.trim()) submit({ note: note.trim() })
  }}>
    <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium">{step.note}
      <input className={input} data-note={index} value={note} required maxLength={500}
        onChange={event => setNote(event.currentTarget.value)} disabled={disabled} />
    </label>
    <button data-step={index} className={button + " min-h-11"} disabled={disabled || !note.trim()}>{step.button}</button>
  </form>
}

`

const priorNotes = `                {collection.transitions.map((step, index) => step.note && row.notes[index] &&
                  <p key={index} className="rounded-lg border-l-2 border-stone-300 bg-white px-3 py-2 text-sm leading-6">
                    <span className="block font-medium text-stone-600">{step.note}</span>
                    <span data-saved-note={index}>{row.notes[index]}</span>
                  </p>)}
`

const nextStep = `                <NextStep key={tag + step.path + step.method} step={step} index={j} disabled={busy || stale}
                  submit={body => void save({ method: step.method, path: step.path.replace(/:[A-Za-z]\\w*/, String(row.id)),
                    target: { collection: i, id: row.id, claim: step.actor === "claim" } }, body)} />)}`

const submitted = `    if (!row.notes || typeof row.notes !== "object" || Array.isArray(row.notes) ||
        !Object.entries(row.notes).every(([j, note]) => collection.transitions[Number(j)]?.note && typeof note === "string")) {
      throw Error("Invalid note")
    }
`

const liveReading = (personal: boolean, modeled: boolean) => `  const [paused, setPaused] = useState(false)
  const stopReading = useRef<() => void>(() => {})

  useEffect(() => {
    if (!tag || busy || stale${personal ? " || savingFile" : ""}) return
    const lifetime = new AbortController()
    let current: AbortController | undefined
    let timer: number | undefined
    let delay = 2000

    function suspend() {
      window.clearTimeout(timer)
      current?.abort()
      current = undefined
    }
    function schedule() {
      if (!lifetime.signal.aborted && document.visibilityState === "visible") timer = window.setTimeout(update, delay)
    }
    async function update() {
      if (current || lifetime.signal.aborted || document.visibilityState !== "visible") return
      const read = new AbortController()
      current = read
      try {
        const signal = AbortSignal.any([read.signal, AbortSignal.timeout(8000)])
${modeled ? `        const [rows, results] = await Promise.all([
          Promise.all(plan.collections.map(collection => list(collection, tag, signal))),
          Promise.all(plan.reports.map(report => summary(report.read, tag, signal))),
        ])` : "        const rows = await Promise.all(plan.collections.map(collection => list(collection, tag, signal)))"}
        if (read.signal.aborted) return
        setItems(previous => JSON.stringify(rows) === JSON.stringify(previous) ? previous : rows)
${modeled ? "        setTotals(previous => JSON.stringify(results) === JSON.stringify(previous) ? previous : results)\n" : ""}        setPaused(false)
        delay = 2000
      } catch (reason) {
        if (read.signal.aborted) return
        if (reason instanceof Response && reason.status === 412) {
          lifetime.abort()
          reset("This browser switched sessions.")
          return
        }
        setPaused(true)
        delay = Math.min(30000, delay * 2)
      } finally {
        if (!read.signal.aborted) {
          current = undefined
          schedule()
        }
      }
    }
    function resume() {
      suspend()
      if (document.visibilityState === "visible") void update()
    }
    const stop = () => {
      lifetime.abort()
      suspend()
    }
    stopReading.current = stop
    document.addEventListener("visibilitychange", resume, { signal: lifetime.signal })
    window.addEventListener("online", resume, { signal: lifetime.signal })
    schedule()
    return stop
  }, [tag, busy, stale${personal ? ", savingFile" : ""}])

`

/** @throws {never} */
export function workflowScreen(config: string, personal = false, linked = false, showStatus = false, modeled: boolean | "steps" = false, live = false) {
  const steps = modeled === "steps"
  return `import { useEffect, useState${live ? ", useRef" : ""} } from "react"
${personal ? 'import PersonalFile, { directory, type FileActions } from "./PersonalFile.tsx"\n' : ""}
type Target = { collection: number, id: number, claim: boolean }
type Route = { method: string, path: string }
type Form = Record<string, string>
${linked ? entryTypes : ""}type Entry = { id: number, owner: string, status: string, assignee: string | null, values: Form${steps ? ", notes: Form" : ""}${linked ? ", replies: Reply[], count: number, marked: boolean" : ""} }
type Change = Route & { from: string, actor: string, button: string${steps ? ", note?: string" : ""} }
type Collection = { title: string, initial: string, fields: { key: string, label: string, maximum?: number${modeled ? ", range?: number[]" : ""} }[],${modeled ? " removal?: Route," : ""} submit: string, empty: string, list: Route, create: Route, transitions: Change[] }
const raw = ${config}
const plan: Omit<typeof raw, "collections" | "leave"${personal ? ' | "file"' : ""}${linked ? ' | "links"' : ""}${modeled ? ' | "reports"' : ""}> & { collections: Collection[], leave: Route | null${personal ? ", file: FileActions" : ""}${linked ? ", links: Actions" : ""}${modeled ? ", reports: { title: string, label: string, source: string, read: Route }[]" : ""} } = raw

function left(value: string, maximum?: number) {
  return maximum === undefined ? undefined : maximum - Array.from(value).length
}

function Counter({ remaining }: { remaining: number | undefined }) {
  if (remaining === undefined) return null
  return <span data-remaining="" role="status" aria-live="polite" className={"text-xs font-medium tabular-nums " + (remaining < 0 ? "text-red-700" : "text-stone-600")}>
    {remaining < 0 ? -remaining + " over" : remaining + " left"}
  </span>
}

${modeled ? totals(live) : ""}async function list(collection: Collection, tag: string${live ? ", signal?: AbortSignal" : ""}) {
  const response = await fetch(collection.list.path, { ${live ? 'signal, cache: "no-store", ' : ""}headers: { "If-Match": tag } })
${live ? "  if (response.status === 412) throw response\n" : ""}  if (!response.ok) throw Error("List failed")
  const rows: unknown = await response.json()
  if (!Array.isArray(rows)) throw Error("No list")
  return rows.map((row): Entry => {
    if (!row || typeof row !== "object" || !Number.isSafeInteger(row.id) || typeof row.status !== "string" ||
        typeof row.owner !== "string" || (row.assignee !== null && typeof row.assignee !== "string")) throw Error("Invalid item")
    const values: Form = {}
    for (const { key${modeled ? ", range" : ""} } of collection.fields) {
${modeled ? `      if (range) { values[key] = numericField(row[key], range); continue }
` : ""}      if (typeof row[key] !== "string") throw Error("Missing field")
      values[key] = row[key]
    }
${steps ? submitted : ""}${linked ? entryRows : ""}    return { id: row.id, status: row.status, owner: row.owner, assignee: row.assignee, values${steps ? ", notes: row.notes" : ""}${linked ? ", replies, count, marked" : ""} }
  })
}

async function session() {
  const response = await fetch(plan.session.path)
  if (response.status === 401) return { name: null, tag: version(response), expires: 0 }
  if (!response.ok) throw Error("Session failed")
  const member: unknown = await response.json()
  if (!member || typeof member !== "object" || !("name" in member) || typeof member.name !== "string") throw Error("Missing name")
  if (!("expires" in member) || typeof member.expires !== "number" || !Number.isSafeInteger(member.expires)) throw Error("Missing expiry")
  return { name: member.name, tag: version(response), expires: member.expires }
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

${steps ? stepControl : ""}${linked ? entryControl : ""}${sessionView}  const [member, setMember] = useState<string | null>(null)
  const [name, setName] = useState("")
  const [drafts, setDrafts] = useState<Record<number, Form>>({})
  const [expires, setExpires] = useState(0)
  const [items, setItems] = useState<Entry[][]>([])
${modeled ? "  const [totals, setTotals] = useState<Total[][]>([])\n" : ""}  const [busy, setBusy] = useState(true)
  const [stale, setStale] = useState(false)
  const [error, setError] = useState("")
  const [conflict, setConflict] = useState<Target | null>(null)
${personal ? `  const [members, setMembers] = useState<string[]>([])
  const [savingFile, setSavingFile] = useState(false)
` : ""}
  useSessionCheck(plan.session.path, tag, busy || stale${personal ? " || savingFile" : ""}, reset)

${live ? liveReading(personal, !!modeled) : ""}  function clear() {
${live ? "    stopReading.current()\n    setPaused(false)\n" : ""}    setMember(null)
    setTag("")
    setExpires(0)
    setName("")
    setDrafts({})
    setConflict(null)
    setItems([])
${modeled ? "    setTotals([])\n" : ""}${personal ? "    setSavingFile(false)\n" : ""}  }

  useEffect(() => {
    if (!expires) return
    const timer = window.setTimeout(() => {
      clear()
      setStale(true)
      setError("Your session expired. Refresh to join again.")
    }, Math.min(604800000, Math.max(0, expires * 1000 - Date.now())))
    return () => window.clearTimeout(timer)
  }, [expires])

  async function read(signal?: AbortSignal, message = signal ? notice : "", target?: Target) {
${live ? "    stopReading.current()\n    setPaused(false)\n" : ""}    setConflict(null)
    let sameSession = false
    try {
      const user = await session()
      if (signal?.aborted) return
      sameSession = user.tag === tag
      const [lists${modeled ? ", results" : ""}${personal ? ", names" : ""}] = await Promise.all([Promise.all(plan.collections.map(collection => list(collection, user.tag)))${modeled ? ", Promise.all(plan.reports.map(report => summary(report.read, user.tag)))" : ""}${personal ? ", directory(plan.file)" : ""}])
      if (signal?.aborted) return
      if (tag && !sameSession) setDrafts({})
      setTag(user.tag)
      if (user.name) setName("")
      setMember(user.name)
      setExpires(user.expires)
${personal ? "      setMembers(names)\n" : ""}      setItems(lists)
${modeled ? "      setTotals(results)\n" : ""}      setStale(false)
      const current = target && sameSession && lists[target.collection]?.some(row => row.id === target.id)
      if (current) setConflict(target)
      setError(current ? "" : message)
    } catch {
      if (signal?.aborted) return
      if (!sameSession && tag) clear()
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

  async function save(route: Route & { target?: Target }, body?: Form, index?: number) {
    if (busy || stale${personal ? " || savingFile" : ""}) return
${live ? "    stopReading.current()\n" : ""}    setBusy(true)
    setConflict(null)
    setError("")
    if (route === plan.leave) clear()
    try {
${modeled ? `      const payload = body && index !== undefined ? Object.fromEntries(plan.collections[index].fields.map(field =>
        [field.key, field.range ? Number(body[field.key]) : body[field.key]])) : body
` : ""}      const response = await fetch(route.path, { method: route.method,
        headers: { "If-Match": tag, ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(${modeled ? "payload" : "body"}) : undefined })
      if (response.status === 412) { switched(); return }
      if (route === plan.leave && !response.ok) throw Error("Sign-out failed")
      if (!response.ok) {
        if (route === plan.join && response.status === 409) setError("That name is taken. Try another.")
        else if (response.status === 400) setError("Check the fields and try again.")
        else if (response.status === 401 || response.status === 403 || response.status === 404 || response.status === 409) {
          await read(undefined, response.status === 401 ? "Join again to continue." : ${linked ? 'response.status === 404 ? "That entry is missing. Choose another." : ' : ""}"This changed. You’re seeing the latest version.",
            response.status === 409 ? route.target : undefined)
        } else setError("Couldn’t save. Please try again.")
        return
      }
      if (route === plan.join || route === plan.leave) changes?.postMessage(null)
      if (route === plan.join) setName(current => current.trim() === body?.[plan.nameField] ? "" : current)
      if (index !== undefined && body) setDrafts(all => {
        const current = all[index] ?? {}
        if (!Object.keys(body).every(key => current[key]?.trim() === body[key])) return all
        return { ...all, [index]: {} }
      })
      await read()
${linked ? "      return true\n" : ""}    } catch {
      if (route === plan.leave) {
        changes?.postMessage(null)
        setStale(true)
        setError("Couldn’t confirm sign-out. Refresh to check.")
      } else setError("Check your connection and try again.")
    } finally {
      setBusy(false)
    }
  }

  const leave = plan.leave
${personal ? "  const working = busy || savingFile\n" : ""}  return <main className="min-h-screen bg-[#f7f6f2] px-5 pb-24 pt-10 text-stone-950 [overflow-wrap:anywhere] sm:px-8 sm:pt-20">
    <div className="mx-auto max-w-2xl">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">{plan.title}</h1>
        <div className="flex flex-wrap items-center gap-4">
          {member && <strong data-account="" className="text-sm">{member}</strong>}
          {member && leave && <button id="leave" className={link} disabled={${personal ? "working" : "busy"} || stale} onClick={() => void save(leave)}>{plan.leaveButton}</button>}
          <button className={link} disabled={${personal ? "working" : "busy"}} onClick={() => { setBusy(true); void read() }}>Refresh</button>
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
${live ? '      {paused && !error && !busy && <p role="status" className="mt-4 text-sm text-amber-800">Updates paused. Reconnecting…</p>}\n' : ""}      {error && <p role="alert" className="mt-4 text-sm text-red-800">{error}</p>}
      {busy && <p role="status" className="mt-4 text-sm text-stone-500">{items.length ? "Updating…" : "Loading…"}</p>}
${modeled && !personal ? `      {!member && <p className="mt-3 text-sm text-stone-600">Access lasts up to seven days in this browser. Signing out ends access. Your name stays registered${linked ? " and visible on public posts" : ""}.</p>}
` : ""}${linked && !personal && !modeled ? `      {!member && <p className="mt-3 text-sm text-stone-600">Access lasts up to seven days here. Signing out ends access. Your name stays on public posts.</p>}
` : ""}${personal ? `      {!member && <p className="mt-3 text-sm text-stone-600">Access lasts up to seven days in this browser. Signing out leaves your file in storage.${linked ? " Your name stays on public posts." : ""} Your name alone can’t restore access.</p>}
      {member && !stale && <PersonalFile key={tag} actions={plan.file} tag={tag} switched={switched} busy={busy} block={setSavingFile} expired={() => {
        reset("Your session ended.")
      }} />}
      {plan.file.directory && <section className="mt-9" aria-labelledby="directory-title">
        <h2 className="mb-3 text-xl font-semibold tracking-tight" id="directory-title">{plan.file.directoryTitle}</h2>
        {members.length ? <ul id="members" className="divide-y divide-stone-200">{members.map(name => <li key={name} className="py-3">{name}</li>)}</ul>
          : !busy && !stale && <p className="text-sm text-stone-600">No members yet.</p>}
      </section>}
` : ""}      {plan.collections.map((collection, i) => {
        const draft = drafts[i] ?? {}
        const ready = collection.fields.every(({ key, maximum${modeled ? ", range" : ""} }) => draft[key]?.trim() && ${modeled ? "within(draft[key], range) && " : ""}(left(draft[key], maximum) ?? 0) >= 0)
        const rows = items[i] ?? []
        return <section data-list={i} key={collection.list.path} className="mt-10">
          {collection.title !== plan.title && <h2 className="mb-4 text-xl font-semibold tracking-tight">{collection.title}</h2>}
          {member && <form className={collection.fields.length === 1 ? "mb-5 flex flex-wrap items-end gap-3" : "mb-6 grid gap-3 rounded-2xl border border-stone-200 bg-white ${steps ? "items-start p-4 min-[420px]:grid-cols-2 sm:p-5" : "p-5"}"} onSubmit={event => {
            event.preventDefault()
            if (ready) void save(collection.create, Object.fromEntries(collection.fields.map(({ key }) => [key, draft[key].trim()])), i)
          }}>
            {collection.fields.map(({ key, label, maximum${modeled ? ", range" : ""} }, j) => <label className="grid min-w-0 flex-1 basis-40 gap-2 text-sm font-semibold" key={key}>
              {label}
              <input className={input} ${modeled ? `{...(range ? { type: "number", min: range[0], max: range[1], step: 1, "aria-describedby": "hint-" + i + "-" + j } : {})}
                ` : ""}id={"field-" + i + "-" + j} aria-label={label} required value={draft[key] ?? ""} maxLength={maximum ? undefined : 500}
                aria-invalid={${modeled ? '(!!draft[key] && !within(draft[key], range)) || ' : ""}(left(draft[key] ?? "", maximum) ?? 0) < 0}
                onChange={event => {
                  const value = event.currentTarget.value
                  setDrafts(all => ({ ...all, [i]: { ...all[i], [key]: value } }))
                }} />
${modeled ? `              {range && <span id={"hint-" + i + "-" + j} className="text-xs font-normal text-stone-600">Whole numbers from {range[0]} to {range[1]}</span>}
` : ""}              <Counter remaining={left(draft[key] ?? "", maximum)} />
            </label>)}
            <button id={"save-" + i} className={button + " min-h-[46px] max-w-full justify-self-end${steps ? " col-span-full" : ""}"} disabled={!ready || ${personal ? "working" : "busy"} || stale}>{collection.submit}</button>
          </form>}
${modeled ? rankings : ""}          {!busy && !stale && !rows.length && <p className="py-6 text-stone-500">{collection.empty}</p>}
          <ul className="divide-y divide-stone-300 border-t border-stone-300">
            {rows.map(row => <li key={row.id} className="flex ${steps ? "flex-col items-start" : "flex-wrap items-center justify-between"} gap-4 py-5">
              <div className="grid min-w-0 ${steps ? "w-full" : "flex-1 basis-56"} gap-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone-600">
${modeled === true || linked && !showStatus ? "" : '                  <span data-status="" className={"rounded-md px-2 py-1 text-xs font-medium " + (row.status === collection.initial ? "bg-emerald-100 text-emerald-950" : collection.transitions.some(step => step.from === row.status) ? "bg-orange-100 text-orange-950" : "bg-stone-200 text-stone-700")}>{row.status}</span>\n'}                  <span>By <span data-owner="">{row.owner}</span></span>
                  {row.assignee && <span>Assigned to <span data-assignee="">{row.assignee}</span></span>}
                </div>
                {collection.fields.map(({key, label}, j) => j === 0
                  ? <h3 key={key} className="text-lg font-semibold leading-snug">{row.values[key]}</h3>
                  : <p key={key} className="text-sm"><span className="text-stone-500">{label}</span> {row.values[key]}</p>)}
${steps ? priorNotes : ""}                {conflict?.collection === i && conflict.id === row.id && <p role="alert" className="text-sm font-medium text-orange-900">
                  {conflict.claim && row.assignee && row.assignee !== member
                    ? row.assignee + " already took this."
                    : "This changed. You’re seeing the latest version."}
                </p>}
              </div>
              {collection.transitions.map((step, j) => allowed(step, row, member) &&
${steps ? nextStep : `                <button data-step={j} className={button} key={step.path + step.method} disabled={${personal ? "working" : "busy"} || stale}
                  onClick={() => void save({ method: step.method, path: step.path.replace(/:[A-Za-z]\\w*/, String(row.id)),
                    target: { collection: i, id: row.id, claim: step.actor === "claim" } })}>{step.button}</button>)}`}
${modeled ? removeButton : ""}${linked ? `              <Responses key={tag} member={member} row={row} locked={${personal ? "working" : "busy"} || stale} save={save} />\n` : ""}            </li>)}
          </ul>
        </section>
      })}
    </div>
  </main>
}
`
}
