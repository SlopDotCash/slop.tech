// spec/chat/index.md, "Story: Talk to one chat per project"
export const fileRegistration = `
if (plan.file.directory) register(plan.file.directory, false, async ({ all, json }) =>
  json(await all("SELECT name FROM members ORDER BY name COLLATE NOCASE, name")))
for (const route of [plan.file.read, plan.file.upload, plan.file.deletion]) {
  if (route) handlers[route.method + " " + route.path] = personal(route.path, route.status)
}
`

export const filePanel = `import { useEffect, useState } from "react"

type Route = { method: string, path: string }
export type FileActions = {
  title: string, save: string, download: string, remove: string, directoryTitle: string
  upload: Route, read: Route, deletion: Route | null, directory: Route | null
}
type Stored = { bytes: Blob, image: boolean, name: string }
type Current = Stored | "reading" | "missing" | "failed"
type Properties = { actions: FileActions, tag: string, switched: () => void, busy: boolean, block: (value: boolean) => void, expired: () => void }

export async function directory(actions: FileActions): Promise<string[]> {
  if (!actions.directory) return []
  const response = await fetch(actions.directory.path)
  if (!response.ok) throw Error("Directory unavailable")
  const rows: unknown = await response.json()
  if (!Array.isArray(rows)) throw Error("Directory unavailable")
  return rows.map(row => {
    if (!row || typeof row.name !== "string") throw Error("Invalid name")
    return row.name
  })
}

async function original(response: Response): Promise<Stored> {
  const bytes = await response.blob()
  const head = new Uint8Array(await bytes.slice(0, 12).arrayBuffer())
  const prefix = String.fromCharCode(...head)
  const kind = prefix.startsWith("\\x89PNG\\r\\n\\x1a\\n") ? "png"
    : prefix.startsWith("\\xff\\xd8\\xff") ? "jpeg"
    : prefix.startsWith("RIFF") && prefix.slice(8) === "WEBP" ? "webp" : ""
  const file = kind ? bytes.slice(0, bytes.size, "image/" + kind) : bytes
  return { bytes: file, image: !!kind, name: "original." + (kind || (prefix.startsWith("%PDF-") ? "pdf" : "bin")) }
}

export default function PersonalFile({ actions, tag, switched, busy, block, expired }: Properties) {
  const [current, setCurrent] = useState<Current>("reading")
  const [url, setUrl] = useState("")
  const [choice, setChoice] = useState<File | null>(null)
  const [generation, setGeneration] = useState(0)
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(actions.read.path, { signal: controller.signal, headers: { "If-Match": tag } })
        if (response.status === 412 && !controller.signal.aborted) { switched(); return }
        if (response.status === 401 && !controller.signal.aborted) { expired(); return }
        const result = response.ok ? await original(response) : response.status === 404 ? "missing" : "failed"
        if (!controller.signal.aborted) setCurrent(result)
      } catch {
        if (!controller.signal.aborted) setCurrent("failed")
      }
    }
    void load()
    return () => controller.abort()
  }, [actions, tag, retry])

  useEffect(() => {
    if (typeof current !== "object") { setUrl(""); return }
    const link = URL.createObjectURL(current.bytes)
    setUrl(link)
    return () => URL.revokeObjectURL(link)
  }, [current])

  const disabled = busy || pending || current === "reading" || current === "failed"
  async function submit(route: Route, body?: File) {
    if (disabled) return
    if (body && (!body.size || body.size > 8 * 1024 * 1024)) {
      setError(body.size ? "Choose a file up to 8 MiB." : "Choose a file with content.")
      return
    }
    setError("")
    setPending(true)
    block(true)
    try {
      const response = await fetch(route.path, { method: route.method,
        headers: { "If-Match": tag, ...(body ? { "Content-Type": "application/octet-stream" } : {}) }, body })
      if (response.status === 412) { switched(); return }
      if (response.status === 401) { expired(); return }
      if (!response.ok && !(response.status === 404 && !body)) {
        setError(response.status === 413 ? "Choose a file up to 8 MiB." : "Couldn’t save this change. Try again.")
        return
      }
      setUrl("")
      setChoice(null)
      setGeneration(n => n + 1)
      if (!body) { setCurrent("missing"); return }
      setCurrent("reading")
      const result = await fetch(actions.read.path, { headers: { "If-Match": tag } })
      if (result.status === 412) { switched(); return }
      if (result.status === 401) { expired(); return }
      setCurrent(result.ok ? await original(result) : "failed")
    } catch {
      setCurrent("failed")
    } finally {
      block(false)
      setPending(false)
    }
  }

  const deletion = actions.deletion
  return <section className="my-9 border-y border-stone-300 py-6" aria-labelledby="file-heading">
    <h2 id="file-heading" className="text-xl font-semibold tracking-tight">{actions.title}</h2>
    {current === "failed" ? <p role="alert" className="mt-3 text-sm text-red-800">Couldn’t confirm your file.{" "}
      <button type="button" className="underline" disabled={busy || pending} onClick={() => { setCurrent("reading"); setRetry(n => n + 1) }}>Try again</button></p>
      : typeof current === "string" ? <p role="status" id="file-state" className="mt-3 text-sm text-stone-600">{current === "reading" ? "Checking…" : "No file yet."}</p>
      : <>
        {url && current.image && <img src={url} className="mt-5 max-h-64 w-full rounded-lg object-contain" alt={actions.title} />}
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <span role="status" id="file-state" data-size={current.bytes.size} className="text-stone-600">Saved · {current.bytes.size.toLocaleString()} bytes</span>
          {url && <a id="download" href={url} download={current.name} className="font-semibold underline underline-offset-4">{actions.download}</a>}
          {deletion && <button id="remove-file" type="button" disabled={disabled} onClick={() => void submit(deletion)}
            className="py-2 text-red-800 disabled:opacity-40">{actions.remove}</button>}
        </div>
      </>}
    <form className="mt-5 grid min-w-0 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={event => {
      event.preventDefault()
      if (choice) void submit(actions.upload, choice)
    }}>
      <label className="grid min-w-0 gap-2 text-sm text-stone-600">Private · Up to 8 MiB
        <input key={generation} id="file" type="file" required disabled={disabled} className="w-full min-w-0 text-sm file:mr-3 file:rounded-lg file:bg-stone-200 file:px-4 file:py-3 file:font-semibold file:text-stone-950"
          onChange={event => { setError(""); setChoice(event.currentTarget.files?.[0] ?? null) }} />
      </label>
      <button id="save-file" disabled={disabled || !choice}
        className="rounded-lg bg-stone-950 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40">{pending ? "Saving…" : actions.save}</button>
    </form>
    {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
  </section>
}
`
