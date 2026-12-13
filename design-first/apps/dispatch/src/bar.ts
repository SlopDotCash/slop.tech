import { Schema } from "effect"
import * as Option from "effect/Option"
import type { Part } from "./hostname.ts"
import type { DispatchWorkerFetcher } from "./platform.ts"
import { escapeHtml } from "./security.ts"

const PageCard = Schema.Struct({ app: Schema.String, maker: Schema.String, address: Schema.String })
export type PageCard = typeof PageCard.Type
const PublicCard = Schema.Struct({ ...PageCard.fields, part: Schema.Literals(["published", "preview"]) })

export const pagePath = "/api/v1/page"
export const reportPath = "/report"

/** @throws {never} */
export function barred(request: Request, response: Response): boolean {
  const mode = request.headers.get("sec-fetch-mode")
  const dest = request.headers.get("sec-fetch-dest")
  const opensAPage = mode === "navigate" || dest === "document" || (mode === null && dest === null)
  const html = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() === "text/html"
  const download = /^\s*attachment\b/i.test(response.headers.get("content-disposition") ?? "")
  return request.method.toUpperCase() === "GET" && opensAPage && response.status === 200 && html && !download
}

export async function cardOf(control: DispatchWorkerFetcher, origin: string, host: string, part: Part | undefined, signal: AbortSignal): Promise<PageCard | undefined> {
  if (part === undefined) return undefined
  const ask = new URL(pagePath, origin)
  ask.searchParams.set("host", host)
  const answered = await control.fetch(new Request(ask, { signal, redirect: "manual", credentials: "omit", headers: { accept: "application/json" } }))
  if (!answered.ok) return undefined
  const card = Option.getOrUndefined(Schema.decodeUnknownOption(PublicCard)(await answered.json()))
  return card?.address === host && card.part === part ? card : undefined
}

/** @throws {never} */
export function reportUrl(origin: string, host: string): string {
  const report = new URL(reportPath, origin)
  report.searchParams.set("page", host)
  return report.toString()
}

const barStyle = "all:initial;display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline;box-sizing:border-box;width:100%;padding:8px 16px;border-top:1px solid #e5e5e5;background:#fafafa;color:#525252;font:13px/1.4 system-ui,sans-serif"
const nameStyle = "all:initial;font:600 13px/1.4 system-ui,sans-serif;color:#171717"
const textStyle = "all:initial;font:13px/1.4 system-ui,sans-serif;color:#525252"
const linkStyle = "all:initial;margin-left:auto;font:13px/1.4 system-ui,sans-serif;color:#171717;text-decoration:underline;cursor:pointer"

/** @throws {never} */
function barHtml(card: PageCard, report: string): string {
  const named = card.app === "" ? [] : [`<span style="${nameStyle}">${escapeHtml(card.app)}</span>`]
  const maker = card.maker === "" ? [] : [`<span style="${textStyle}">by ${escapeHtml(card.maker)}</span>`]
  return [
    `<footer data-slop-bar="" aria-label="About this page" style="${barStyle}">`,
    ...named,
    ...maker,
    `<span style="${textStyle}">${escapeHtml(card.address)}</span>`,
    `<a href="${escapeHtml(report)}" target="_blank" rel="noopener noreferrer" style="${linkStyle}">Report this page</a>`,
    "</footer>",
  ].join("")
}

const closingBytes = 1024

/** @throws {TypeError} */
export function withBar(response: Response, origin: string, host: string, card?: PageCard) {
  const bar = new TextEncoder().encode(barHtml(card ?? { app: "", maker: "", address: host }, reportUrl(origin, host)))
  const reader = response.body?.getReader()
  const egress = Promise.withResolvers<number>()
  let sent = 0
  let tail = new Uint8Array()
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const send = (chunk: Uint8Array) => {
        if (chunk.length === 0) return
        controller.enqueue(chunk)
        sent += chunk.length
      }
      try {
        const before = sent
        while (sent === before) {
          const next = await reader?.read()
          if (next === undefined || next.done) {
            let end = tail.length
            for (const closing of String.fromCharCode(...tail).matchAll(/<\/body[\t\n\f\r ]*>/gi)) end = closing.index
            send(tail.subarray(0, end))
            send(bar)
            send(tail.subarray(end))
            controller.close()
            egress.resolve(sent)
            return
          }
          const chunk: unknown = next.value
          if (!(chunk instanceof Uint8Array)) throw new TypeError("Expected bytes from the app")
          const fromChunk = Math.max(0, chunk.length - closingBytes)
          const fromTail = Math.max(0, tail.length + chunk.length - closingBytes)
          const kept = tail.subarray(fromTail)
          const pending = new Uint8Array(kept.length + chunk.length - fromChunk)
          pending.set(kept)
          pending.set(chunk.subarray(fromChunk), kept.length)
          send(tail.subarray(0, fromTail))
          send(chunk.subarray(0, fromChunk))
          tail = pending
        }
      } catch (cause) {
        egress.resolve(sent)
        controller.error(cause)
      }
    },
    cancel(reason) {
      egress.resolve(sent)
      return reader?.cancel(reason)
    },
  })
  const headers = new Headers(response.headers)
  for (const header of [
    "content-length", "content-encoding", "etag", "last-modified", "content-md5", "digest", "content-digest",
    "repr-digest", "content-range", "accept-ranges", "expires", "age", "cdn-cache-control", "cloudflare-cdn-cache-control", "surrogate-control",
  ]) headers.delete(header)
  headers.set("cache-control", "private, no-store")
  return { response: new Response(body, { status: response.status, statusText: response.statusText, headers }), readEgress: () => egress.promise }
}
