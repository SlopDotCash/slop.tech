// spec/projects/index.md, "Story: Start a project from a prompt"
import { Schema } from "effect"

const strings = Schema.Record(Schema.String, Schema.String)
const response = Schema.Struct({ status: Schema.Number, body: Schema.String })
const reads = Schema.Struct({
  roles: strings,
  responses: Schema.Record(Schema.String, Schema.Record(Schema.String, response)),
})
export const client = Schema.Struct({
  revision: Schema.String,
  pages: strings,
  scripts: strings,
  assets: strings,
  reads,
})
type Client = typeof client.Type

function install({
  scripts,
  assets,
  route,
  host,
  site,
}: Pick<Client, "scripts" | "assets"> & { route: string; host: string; site: string }) {
  class GuestURL extends URL {
    override get hash() {
      return super.hash
    }
    override set hash(value: string) {
      const oldURL = this.href
      super.hash = value
      const newURL = this.href
      if (newURL !== oldURL) window.dispatchEvent(new HashChangeEvent("hashchange", { oldURL, newURL }))
    }
  }
  const here = new GuestURL(route, site)
  Object.defineProperty(window, "guestLocation", { value: here })
  for (const name of ["localStorage", "sessionStorage"]) {
    const data = new Map<string, string>()
    Object.defineProperty(window, name, {
      value: {
        get length() {
          return data.size
        },
        getItem: (key: string) => data.get(key) ?? null,
        key: (index: number) => [...data.keys()][index] ?? null,
        setItem: (key: string, value: string) => data.set(key, String(value)),
        removeItem: (key: string) => data.delete(key),
        clear: () => data.clear(),
      },
    })
  }

  const samples = new Promise<Client["reads"]>((resolve) => {
    const receive = (event: MessageEvent<{ type: string; reads: Client["reads"] }>) => {
      if (event.source !== parent || event.origin !== host || event.data?.type !== "guest:sample") return
      removeEventListener("message", receive)
      resolve(event.data.reads)
    }
    addEventListener("message", receive)
  })
  const blocked = () => parent.postMessage({ type: "guest:readonly" }, host)
  Object.assign(here, { assign: blocked, replace: blocked, reload: blocked })
  window.fetch = async (input, init) => {
    const request = input instanceof Request ? input : undefined
    if ((init?.method ?? request?.method ?? "GET").toUpperCase() !== "GET") {
      blocked()
      return Response.json({ error: "Guest previews are read-only." }, { status: 403 })
    }
    const { pathname, search } = new URL(input instanceof Request ? input.url : input, here)
    const { roles, responses } = await samples
    const role = roles[here.pathname] ?? "contributor"
    const persona = here.pathname === "/login" ? "public" : role === "public" ? "contributor" : role
    for (const group of [persona, "public"]) {
      const reads = responses[group]
      const sample = reads?.[pathname + search] ?? reads?.[pathname]
      if (sample)
        return new Response(sample.body, { status: sample.status, headers: { "content-type": "application/json" } })
    }
    return Response.json({ error: "No sample data for this view." }, { status: 404 })
  }
  const update: History["pushState"] = (state, _, url) => {
    if (url) here.href = new URL(url, here).href
    Object.defineProperty(history, "state", { configurable: true, value: state })
  }
  history.pushState = update
  history.replaceState = update
  addEventListener("click", (event) => {
    const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null
    if (!anchor || event.defaultPrevented) return
    event.preventDefault()
    const href = anchor.getAttribute("href")
    if (!href) return
    const url = new URL(href, here)
    if (url.origin !== here.origin) blocked()
    else if (href.startsWith("#")) {
      const target = document.getElementById(url.hash.slice(1))
      if (target) target.scrollIntoView()
      else if (url.hash) here.hash = url.hash
    } else parent.postMessage({ type: "guest:screen", path: url.pathname, anchor: url.hash.slice(1) }, host)
  })
  addEventListener("submit", (event) => event.preventDefault())

  Object.defineProperty(window, "EventSource", {
    value: class extends EventTarget {
      close() {}
    },
  })
  const asset = (src: string) => {
    if (src.startsWith("data:") || src.startsWith("blob:")) return src
    return assets[new URL(src, here).pathname.slice(1)] ?? "data:,"
  }
  HTMLImageElement.prototype.setAttribute = function (name, value) {
    return Element.prototype.setAttribute.call(this, name, name === "src" ? asset(value) : value)
  }
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src")
  if (src)
    Object.defineProperty(HTMLImageElement.prototype, "src", {
      ...src,
      set(value: string) {
        src.set?.call(this, asset(value))
      },
    })

  const imports: Record<string, string> = {}
  for (const [file, code] of Object.entries(scripts)) {
    imports["guest/" + file] = URL.createObjectURL(new Blob([code], { type: "text/javascript" }))
  }
  const map = document.createElement("script")
  map.type = "importmap"
  map.textContent = JSON.stringify({ imports })
  document.head.append(map)
}

const policy =
  "default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline' blob:; img-src data: blob:; font-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'"
export function frameDocument({ pages, scripts, assets }: Client, route: string, site: string) {
  const html = pages[new URL(route, site).pathname.split("/").at(-1) ?? ""] ?? pages["index.html"]
  const modules = html.includes('type="module"')
  const input = JSON.stringify({
    scripts: modules ? scripts : {},
    assets,
    route,
    site,
    host: location.origin,
  }).replaceAll("<", "\\u003c")
  const bridge =
    '<meta http-equiv="Content-Security-Policy" content="' +
    policy +
    '"><script>(' +
    install.toString() +
    ")(" +
    input +
    ")</script>"
  return html
    .replace(
      /<script src="guest\/([^"]+)"><\/script>/g,
      (_, file: string) => "<script>" + scripts[file].replaceAll("</script", "<\\/script") + "</script>",
    )
    .replace(/<head>/i, () => "<head>" + bridge)
}

export function unpack(body: ReadableStream<Uint8Array<ArrayBuffer>>, signal: AbortSignal) {
  return new Response(body.pipeThrough(new DecompressionStream("gzip"), { signal })).json()
}
