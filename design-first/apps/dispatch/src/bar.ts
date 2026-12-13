import { Schema } from "effect"
import * as Option from "effect/Option"
import type { Part } from "./hostname.ts"
import type { CardCache, DispatchWorkerFetcher } from "./platform.ts"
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

export interface CardAsking {
  readonly control: DispatchWorkerFetcher
  readonly cache: CardCache | undefined
  readonly origin: string
  readonly host: string
  readonly app: string
  readonly part: Part | undefined
}

const cardLifeS = 300
const cardWaitMs = 1000

async function cardFrom(answered: Response | undefined, asking: CardAsking): Promise<PageCard | undefined> {
  if (answered === undefined || !answered.ok) return undefined
  const card = Option.getOrUndefined(Schema.decodeUnknownOption(PublicCard)(await answered.json()))
  return card?.address === asking.host && card.part === asking.part ? card : undefined
}

async function askedCard(asking: CardAsking): Promise<PageCard | undefined> {
  if (asking.part === undefined) return undefined
  const ask = new URL(pagePath, asking.origin)
  ask.searchParams.set("host", asking.host)
  const keyed = new URL(ask)
  keyed.searchParams.set("app", asking.app)
  const key = new Request(keyed)
  const kept = await cardFrom(await asking.cache?.match(key).catch(() => undefined), asking)
  if (kept !== undefined) return kept
  const signal = AbortSignal.timeout(cardWaitMs)
  const card = await cardFrom(await asking.control.fetch(new Request(ask, { signal, redirect: "manual", credentials: "omit", headers: { accept: "application/json" } })), asking)
  if (card === undefined) return undefined
  const keep = new Response(JSON.stringify({ ...card, part: asking.part }), { headers: { "content-type": "application/json", "cache-control": `public, max-age=${cardLifeS}` } })
  await asking.cache?.put(key, keep).catch(() => undefined)
  return card
}

/** @throws {never} */
export function cardOf(asking: CardAsking): Promise<PageCard | undefined> {
  return askedCard(asking).catch(() => undefined)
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

const unkept = [
  "content-length", "content-encoding", "etag", "last-modified", "content-md5", "digest", "content-digest",
  "repr-digest", "content-range", "accept-ranges", "expires", "age", "cdn-cache-control", "cloudflare-cdn-cache-control", "surrogate-control",
]

/** @throws {never} */
function barredHeaders(response: Response, tag: string | undefined): Headers {
  const headers = new Headers(response.headers)
  for (const header of unkept) headers.delete(header)
  headers.set("cache-control", "private, no-cache")
  if (tag !== undefined) headers.set("etag", tag)
  return headers
}

const encoder = new TextEncoder()

async function tagOf(validator: string, bar: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(`${validator}\n${bar}`)))
  return `W/"${[...digest.subarray(0, 16)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}"`
}

/** @throws {never} */
function asksFor(request: Request, tag: string): boolean {
  const asked = request.headers.get("if-none-match") ?? ""
  return asked.trim() === "*" || asked.split(",").some((each) => each.trim().replace(/^W\//, "") === tag.replace(/^W\//, ""))
}

export async function barredPage(request: Request, response: Response, origin: string, host: string, card: Promise<PageCard | undefined>) {
  const validator = response.headers.get("etag") ?? response.headers.get("last-modified")
  if (validator === null) return withBar(response, origin, host, card, undefined)
  const bar = barHtml((await card) ?? { app: "", maker: "", address: host }, reportUrl(origin, host))
  const tag = await tagOf(validator, bar)
  if (!asksFor(request, tag)) return withBar(response, origin, host, card, tag)
  await response.body?.cancel().catch(() => undefined)
  return { response: new Response(null, { status: 304, headers: barredHeaders(response, tag) }), readEgress: () => Promise.resolve(0) }
}

/** @throws {TypeError} */
function withBar(response: Response, origin: string, host: string, card: Promise<PageCard | undefined>, tag: string | undefined) {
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
            send(encoder.encode(barHtml((await card) ?? { app: "", maker: "", address: host }, reportUrl(origin, host))))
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
  return { response: new Response(body, { status: response.status, statusText: response.statusText, headers: barredHeaders(response, tag) }), readEgress: () => egress.promise }
}
