import { Schema } from "effect"
import * as Option from "effect/Option"
import type { DispatchWorkerFetcher } from "./platform.ts"
import { escapeHtml } from "./security.ts"

const PageCard = Schema.Struct({ app: Schema.String, maker: Schema.String, address: Schema.String })
export type PageCard = typeof PageCard.Type

export const pagePath = "/api/v1/page"
export const reportPath = "/report"

/** @throws {never} */
export function barred(request: Request, response: Response): boolean {
  const mode = request.headers.get("sec-fetch-mode")
  const dest = request.headers.get("sec-fetch-dest")
  const opensAPage = mode === "navigate" || dest === "document" || (mode === null && dest === null)
  const html = (response.headers.get("content-type") ?? "").toLowerCase().startsWith("text/html")
  return request.method.toUpperCase() === "GET" && opensAPage && response.status === 200 && html
}

async function cardOf(control: DispatchWorkerFetcher, origin: string, host: string): Promise<PageCard> {
  const ask = new URL(pagePath, origin)
  ask.searchParams.set("host", host)
  const unnamed: PageCard = { app: "", maker: "", address: host }
  const answered = await control.fetch(new Request(ask, { headers: { accept: "application/json" } })).catch(() => undefined)
  if (answered === undefined || !answered.ok) return unnamed
  const raw: unknown = await answered.json().catch(() => undefined)
  return Option.getOrElse(Schema.decodeUnknownOption(PageCard)(raw), () => unnamed)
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

export async function withBar(response: Response, control: DispatchWorkerFetcher, origin: string, host: string): Promise<Response> {
  const bar = barHtml(await cardOf(control, origin, host), reportUrl(origin, host))
  const html = await response.text()
  const end = html.toLowerCase().lastIndexOf("</body>")
  const body = end < 0 ? `${html}${bar}` : `${html.slice(0, end)}${bar}${html.slice(end)}`
  const headers = new Headers(response.headers)
  headers.delete("content-length")
  headers.delete("content-encoding")
  return new Response(body, { status: response.status, statusText: response.statusText, headers })
}
