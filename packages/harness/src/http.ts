import { createHash } from "node:crypto"
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http"

const NAMESPACE_HEADER = "x-vibestack-namespace"

export interface StackExecutionContext {
  /** @throws {never} */ readonly waitUntil: (promise: Promise<unknown>) => void
  /** @throws {never} */ readonly passThroughOnException?: () => void
}

export type WorkerFetchHandler =
  | ((request: Request, ctx: StackExecutionContext) => Promise<Response>)
  | { readonly fetch: (request: Request, env?: unknown, ctx?: StackExecutionContext) => Promise<Response> }

export interface WebhookDeliveryRecord {
  readonly vendor: string
  readonly status: number
  readonly accepted: number
  readonly namespace: string
  readonly at: number
  readonly error?: string
  readonly headers: Readonly<Record<string, string>>
  readonly body: string
}

export interface WebhookResult {
  readonly status: number
  readonly accepted: number
  readonly error?: string
}

export interface LoopbackServer {
  readonly url: string
  readonly flushWaitUntil: () => Promise<void>
  readonly close: () => Promise<void>
}

export interface HttpRequestOptions {
  readonly method?: string
  readonly headers?: Readonly<Record<string, string>>
  readonly body?: unknown
  readonly raw?: string | Uint8Array
  readonly namespace?: string
  readonly host?: string
}

export interface HttpResponse<T = unknown> {
  readonly status: number
  readonly ok: boolean
  readonly headers: Readonly<Record<string, string>>
  readonly text: string
  readonly bytes: Uint8Array
  readonly json: T
}

/** @throws {never} */
export function sha256Digest(vendor: string, body: Uint8Array): string {
  return `${vendor}:${createHash("sha256").update(body).digest("hex")}`
}

/** @throws {never} */
export function toUtf8Bytes(input: string | Uint8Array): Uint8Array {
  return typeof input === "string" ? new Uint8Array(Buffer.from(input, "utf8")) : input
}

/** @throws {never} */
export function toWebHeaders(raw: Readonly<Record<string, string | ReadonlyArray<string> | undefined>>): Headers {
  const headers = new Headers()
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined) continue
    if (typeof value === "string") headers.set(key, value)
    else headers.set(key, value.join(", "))
  }
  return headers
}

/** @throws {never} */
export function bindWorker<Env>(
  worker: { readonly fetch: (request: Request, env: Env, ctx: StackExecutionContext) => Promise<Response> },
  env: Env | (() => Env),
): WorkerFetchHandler {
  const resolveEnv = typeof env === "function" ? (env as () => Env) : () => env
  return (request, ctx) => worker.fetch(request, resolveEnv(), ctx)
}

/** @throws {never} */
function readIncomingBody(req: IncomingMessage): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Array<Buffer> = []
    req.on("data", (chunk: Buffer) => chunks.push(chunk))
    req.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))))
    req.on("error", reject)
  })
}

/** @throws {never} */
function parseJsonSafe(text: string): unknown {
  if (text.trim() === "") return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

/** @throws {never} */
function writeWebResponse(res: ServerResponse, webRes: Response): Promise<void> {
  return (async () => {
    const headerEntries: Record<string, string | Array<string>> = {}
    webRes.headers.forEach((value, key) => {
      const existing = headerEntries[key]
      if (existing === undefined) headerEntries[key] = value
      else if (Array.isArray(existing)) existing.push(value)
      else headerEntries[key] = [existing, value]
    })
    res.writeHead(webRes.status, headerEntries)
    if (webRes.body === null) {
      res.end()
      return
    }
    const buf = new Uint8Array(await webRes.arrayBuffer())
    res.end(Buffer.from(buf))
  })()
}

export function startWebhookServer(
  defaultNamespace: string,
  onHook: (vendor: string, headers: Headers, body: Uint8Array) => Promise<WebhookResult>,
): Promise<LoopbackServer> {
  const server = createServer((req, res) => {
    void (async () => {
      const pathname = (req.url ?? "/").split("?")[0] ?? "/"
      const match = /^\/hooks\/([^/]+)$/.exec(pathname)
      if (match === null) {
        res.writeHead(404, { "content-type": "application/json" }).end(JSON.stringify({ error: "not found" }))
        return
      }
      if ((req.method ?? "GET").toUpperCase() !== "POST") {
        res.writeHead(405, { "content-type": "application/json", allow: "POST" }).end(JSON.stringify({ error: "method not allowed" }))
        return
      }
      const vendor = decodeURIComponent(match[1] ?? "")
      const body = await readIncomingBody(req)
      const headers = toWebHeaders(req.headers)
      if (!headers.has(NAMESPACE_HEADER)) headers.set(NAMESPACE_HEADER, defaultNamespace)
      try {
        const result = await onHook(vendor, headers, body)
        const payload = result.error !== undefined ? { error: result.error } : { accepted: result.accepted }
        res.writeHead(result.status, { "content-type": "application/json" }).end(JSON.stringify(payload))
      } catch (error) {
        res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: String(error) }))
      }
    })()
  })
  return new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => {
      server.unref()
      const addr = server.address()
      const port = typeof addr === "object" && addr !== null ? addr.port : 0
      resolve({
        url: `http://127.0.0.1:${port}`,
        flushWaitUntil: () => Promise.resolve(),
        close: () => new Promise((done) => server.close(() => done())),
      })
    })
  })
}

export function startWorkerHttpServer(handler: WorkerFetchHandler): Promise<LoopbackServer> {
  const invoke = typeof handler === "function" ? handler : (req: Request, ctx: StackExecutionContext) => handler.fetch(req, undefined, ctx)
  const pending: Array<Promise<unknown>> = []
  const server = createServer((req, res) => {
    void (async () => {
      try {
        const method = (req.method ?? "GET").toUpperCase()
        const host = req.headers.host ?? "127.0.0.1"
        const url = `http://${host}${req.url ?? "/"}`
        const headers = toWebHeaders(req.headers)
        const hasBody = method !== "GET" && method !== "HEAD"
        const rawBody = hasBody ? await readIncomingBody(req) : undefined
        const webReq = new Request(url, {
          method,
          headers,
          ...(rawBody !== undefined && rawBody.byteLength > 0 ? { body: Buffer.from(rawBody) } : {}),
        })
        const ctx: StackExecutionContext = {
          waitUntil: (promise) => {
            pending.push(promise.catch(() => undefined))
          },
          passThroughOnException: () => undefined,
        }
        const webRes = await invoke(webReq, ctx)
        await writeWebResponse(res, webRes)
      } catch (error) {
        res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: String(error) }))
      }
    })()
  })
  return new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => {
      server.unref()
      const addr = server.address()
      const port = typeof addr === "object" && addr !== null ? addr.port : 0
      resolve({
        url: `http://127.0.0.1:${port}`,
        flushWaitUntil: async () => {
          while (pending.length > 0) {
            const batch = pending.splice(0, pending.length)
            await Promise.all(batch)
          }
        },
        close: () => new Promise((done) => server.close(() => done())),
      })
    })
  })
}

export function sendHttp<T = unknown>(method: string, url: string, options: HttpRequestOptions = {}): Promise<HttpResponse<T>> {
  const upper = method.toUpperCase()
  const headers: Record<string, string> = {}
  if (options.namespace !== undefined) headers[NAMESPACE_HEADER] = options.namespace
  if (options.body !== undefined) headers["content-type"] = "application/json"
  if (options.headers !== undefined) {
    for (const [k, v] of Object.entries(options.headers)) headers[k.toLowerCase()] = v
  }
  if (options.host !== undefined) headers["host"] = options.host
  const payload =
    upper === "GET" || upper === "HEAD"
      ? undefined
      : options.raw !== undefined
        ? Buffer.from(toUtf8Bytes(options.raw))
        : options.body !== undefined
          ? Buffer.from(JSON.stringify(options.body), "utf8")
          : undefined
  if (payload !== undefined && headers["content-length"] === undefined) {
    headers["content-length"] = String(payload.byteLength)
  }

  const parsed = new URL(url)
  return new Promise((resolve, reject) => {
    const failed = (cause: Error) => reject(new Error(`${upper} ${parsed.pathname} failed`, { cause }))
    const req = httpRequest(
      {
        agent: false,
        hostname: parsed.hostname,
        port: parsed.port === "" ? (parsed.protocol === "https:" ? 443 : 80) : Number(parsed.port),
        path: `${parsed.pathname}${parsed.search}`,
        method: upper,
        headers,
      },
      (res) => {
        const chunks: Array<Buffer> = []
        res.once("error", failed)
        res.on("data", (chunk: Buffer) => chunks.push(chunk))
        res.on("end", () => {
          const buf = Buffer.concat(chunks)
          const bytes = new Uint8Array(buf)
          const text = buf.toString("utf8")
          const resHeaders: Record<string, string> = {}
          for (const [k, v] of Object.entries(res.headers)) {
            if (v === undefined) continue
            resHeaders[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : v
          }
          const status = res.statusCode ?? 0
          resolve({
            status,
            ok: status >= 200 && status < 300,
            headers: resHeaders,
            text,
            bytes,
            json: parseJsonSafe(text) as T,
          })
        })
      },
    )
    req.once("error", failed)
    if (payload !== undefined) req.write(payload)
    req.end()
  })
}
