// spec/design/index.md, "A change names what it keeps by id and gives what is new a placeholder, which the design turns into the next ids"
export type Attr = readonly [name: string, value: string | undefined]

export type Part =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "open"; readonly name: string; readonly attrs: ReadonlyArray<Attr>; readonly selfClosing: boolean }
  | { readonly kind: "close"; readonly name: string }
  | { readonly kind: "raw"; readonly name: string; readonly attrs: ReadonlyArray<Attr>; readonly body: string }

export interface Found {
  readonly token: string
  readonly inside: ReadonlyArray<number>
}

export interface Described {
  readonly token: string
  readonly kind: string
  readonly label: string
  readonly words: string
  readonly to: string | undefined
}

const voids = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"])
const rawText = new Set(["script", "style", "textarea", "title"])
const unsafeTags = new Set([
  "script", "iframe", "object", "embed", "base", "meta", "link", "frame", "frameset", "applet", "noscript", "template",
  "animate", "set", "animatemotion", "animatetransform", "discard",
])
const urlAttrs = new Set(["href", "src", "action", "formaction", "xlink:href", "poster", "background", "srcset", "values", "to", "from", "by"])
const tagName = /^[a-zA-Z][a-zA-Z0-9-]*/
const attrPattern = /\s*([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/y

function attrsOf(source: string): { readonly attrs: ReadonlyArray<Attr>; readonly selfClosing: boolean } {
  const attrs: Array<Attr> = []
  let at = 0
  for (;;) {
    attrPattern.lastIndex = at
    const m = attrPattern.exec(source)
    if (m === null || m[0] === "") break
    attrs.push([m[1].toLowerCase(), m[2] ?? m[3] ?? m[4]])
    at = attrPattern.lastIndex
  }
  return { attrs, selfClosing: /\/\s*$/.test(source.slice(at)) }
}

/** @throws {never} */
export function parse(html: string): ReadonlyArray<Part> {
  const parts: Array<Part> = []
  let at = 0
  const text = (to: number) => {
    if (to > at) parts.push({ kind: "text", text: html.slice(at, to) })
  }
  while (at < html.length) {
    const lt = html.indexOf("<", at)
    if (lt < 0) break
    if (html.startsWith("<!--", lt)) {
      text(lt)
      const end = html.indexOf("-->", lt + 4)
      at = end < 0 ? html.length : end + 3
      continue
    }
    if (html.startsWith("<!", lt) || html.startsWith("<?", lt)) {
      text(lt)
      const end = html.indexOf(">", lt)
      at = end < 0 ? html.length : end + 1
      continue
    }
    const closing = html[lt + 1] === "/"
    const name = tagName.exec(html.slice(lt + (closing ? 2 : 1)))?.[0]
    if (name === undefined) {
      const next = html.indexOf("<", lt + 1)
      text(next < 0 ? html.length : next)
      at = next < 0 ? html.length : next
      continue
    }
    text(lt)
    const end = html.indexOf(">", lt)
    const close = end < 0 ? html.length : end
    const lower = name.toLowerCase()
    if (closing) {
      parts.push({ kind: "close", name: lower })
      at = close + 1
      continue
    }
    const { attrs, selfClosing } = attrsOf(html.slice(lt + 1 + name.length, close))
    if (rawText.has(lower) && !selfClosing) {
      const stop = html.toLowerCase().indexOf(`</${lower}`, close + 1)
      const bodyEnd = stop < 0 ? html.length : stop
      const after = stop < 0 ? html.length : html.indexOf(">", stop)
      parts.push({ kind: "raw", name: lower, attrs, body: html.slice(close + 1, bodyEnd) })
      at = after < 0 ? html.length : after + 1
      continue
    }
    parts.push({ kind: "open", name: lower, attrs, selfClosing })
    at = close + 1
  }
  text(html.length)
  return parts
}

function escapeText(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
}

function escapeAttr(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("\"", "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
}

function decodeEntities(text: string): string {
  return text.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", "\"").replaceAll("&#39;", "'").replaceAll("&nbsp;", " ").replaceAll("&amp;", "&")
}

function attrText(attrs: ReadonlyArray<Attr>): string {
  return attrs.map(([name, value]) => (value === undefined ? ` ${name}` : ` ${name}="${escapeAttr(decodeEntities(value))}"`)).join("")
}

/** @throws {never} */
export function serialise(parts: ReadonlyArray<Part>): string {
  return parts.map((part) => {
    switch (part.kind) {
      case "text": return part.text
      case "open": return `<${part.name}${attrText(part.attrs)}${part.selfClosing ? " /" : ""}>`
      case "close": return `</${part.name}>`
      case "raw": return `<${part.name}${attrText(part.attrs)}>${part.body}</${part.name}>`
    }
  }).join("")
}

function safeUrl(value: string): boolean {
  const plain = Array.from(decodeEntities(value)).filter((c) => c.charCodeAt(0) > 32).join("").toLowerCase()
  return !plain.startsWith("javascript:") && !plain.startsWith("vbscript:") && (!plain.startsWith("data:") || plain.startsWith("data:image/"))
}

function safeAttr([name, value]: Attr): boolean {
  if (name.startsWith("on") || name === "srcdoc" || name === "formaction") return false
  if (value === undefined) return true
  if (urlAttrs.has(name)) return safeUrl(value)
  if (name === "style") return !/expression\s*\(|url\s*\(\s*['"]?\s*javascript:/i.test(decodeEntities(value))
  return true
}

const paragraphEnders = new Set([
  "address", "article", "aside", "blockquote", "details", "div", "dl", "fieldset", "figcaption", "figure", "footer", "form",
  "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "main", "menu", "nav", "ol", "p", "pre", "section", "table", "ul",
])
const scopes = ["button", "table", "td", "th", "caption", "foreignobject"]
const listItems: Readonly<Record<string, { readonly items: ReadonlyArray<string>; readonly lists: ReadonlyArray<string> }>> = {
  li: { items: ["li"], lists: ["ul", "ol", "menu"] },
  dt: { items: ["dt", "dd"], lists: ["dl"] },
  dd: { items: ["dt", "dd"], lists: ["dl"] },
}

function impliedEnd(open: ReadonlyArray<string>, name: string): number {
  const inScope = (at: number, bounds: ReadonlyArray<string>) => at >= 0 && !open.slice(at + 1).some((o) => bounds.includes(o))
  const paragraph = open.lastIndexOf("p")
  if (paragraphEnders.has(name) && inScope(paragraph, scopes)) return paragraph
  const list = listItems[name]
  if (list === undefined) return -1
  const item = Math.max(...list.items.map((i) => open.lastIndexOf(i)))
  return inScope(item, [...list.lists, ...scopes]) ? item : -1
}

/** @throws {never} */
export function sanitise(html: string): string {
  const kept: Array<Part> = []
  const open: Array<string> = []
  let skipping: string | undefined
  let depth = 0
  for (const part of parse(html)) {
    if (skipping !== undefined) {
      if (part.kind === "open" && part.name === skipping && !part.selfClosing) depth += 1
      if (part.kind === "close" && part.name === skipping) {
        depth -= 1
        if (depth === 0) skipping = undefined
      }
      continue
    }
    if ((part.kind === "open" || part.kind === "raw" || part.kind === "close") && unsafeTags.has(part.name)) {
      if (part.kind === "open" && !part.selfClosing && !voids.has(part.name)) {
        skipping = part.name
        depth = 1
      }
      continue
    }
    switch (part.kind) {
      case "text":
        kept.push(part)
        break
      case "raw":
        kept.push({ ...part, attrs: part.attrs.filter(safeAttr), body: part.name === "style" ? part.body.replaceAll("<", "") : escapeText(decodeEntities(part.body)) })
        break
      case "open": {
        const ended = impliedEnd(open, part.name)
        if (ended >= 0) kept.push(...open.splice(ended).reverse().map((name): Part => ({ kind: "close", name })))
        const clean: Part = { ...part, attrs: part.attrs.filter(safeAttr), selfClosing: false }
        if (voids.has(part.name)) kept.push(clean)
        else if (part.selfClosing) kept.push(clean, { kind: "close", name: part.name })
        else {
          kept.push(clean)
          open.push(part.name)
        }
        break
      }
      case "close": {
        const at = open.lastIndexOf(part.name)
        if (at >= 0) kept.push(...open.splice(at).reverse().map((name): Part => ({ kind: "close", name })))
        break
      }
    }
  }
  kept.push(...open.reverse().map((name): Part => ({ kind: "close", name })))
  return serialise(kept)
}

function elOf(attrs: ReadonlyArray<Attr>): string | undefined {
  const found = attrs.find(([name]) => name === "data-el")
  return found === undefined ? undefined : found[1] ?? ""
}

function attrOf(attrs: ReadonlyArray<Attr>, wanted: string): string | undefined {
  return attrs.find(([name]) => name === wanted)?.[1]
}

interface Open {
  readonly name: string
  readonly at: number
  readonly found: number | undefined
}

function leaves(part: Part): boolean {
  return part.kind === "open" && (part.selfClosing || voids.has(part.name))
}

function closing(stack: ReadonlyArray<Open>, name: string): number {
  return stack.map((o) => o.name).lastIndexOf(name)
}

/** @throws {never} */
export function scan(html: string): ReadonlyArray<Found> {
  const found: Array<Found> = []
  const stack: Array<Open> = []
  parse(html).forEach((part, at) => {
    if (part.kind === "close") {
      const top = closing(stack, part.name)
      if (top >= 0) stack.length = top
      return
    }
    if (part.kind === "text") return
    const el = elOf(part.attrs)
    if (el !== undefined) found.push({ token: el, inside: stack.flatMap((o) => (o.found === undefined ? [] : [o.found])) })
    if (part.kind === "open" && !leaves(part)) stack.push({ name: part.name, at, found: el === undefined ? undefined : found.length - 1 })
  })
  return found
}

/** @throws {never} */
export function stamp(html: string, ids: ReadonlyArray<number>): string {
  let n = 0
  return serialise(parse(html).map((part) => {
    if ((part.kind !== "open" && part.kind !== "raw") || elOf(part.attrs) === undefined) return part
    const id = ids[n]
    n += 1
    return id === undefined ? part : { ...part, attrs: part.attrs.map(([name, value]): Attr => (name === "data-el" ? [name, String(id)] : [name, value])) }
  }))
}

function endOf(parts: ReadonlyArray<Part>, from: number): number {
  const start = parts[from]
  if (start.kind === "raw" || leaves(start)) return from + 1
  const stack: Array<Open> = []
  for (const [at, part] of parts.entries()) {
    if (part.kind === "open" && !leaves(part)) stack.push({ name: part.name, at, found: undefined })
    if (part.kind !== "close") continue
    const top = closing(stack, part.name)
    if (top < 0) continue
    const mine = at > from ? stack.findIndex((o) => o.at === from) : -1
    if (mine >= 0 && mine >= top) return mine === top ? at + 1 : at
    stack.length = top
  }
  return parts.length
}

function marked(part: Part): boolean {
  return (part.kind === "open" || part.kind === "raw") && elOf(part.attrs) !== undefined
}

function spanOf(parts: ReadonlyArray<Part>, token: string): { readonly from: number; readonly to: number } | undefined {
  const from = parts.findIndex((part) => (part.kind === "open" || part.kind === "raw") && elOf(part.attrs) === token)
  return from < 0 ? undefined : { from, to: endOf(parts, from) }
}

function wordsAt(parts: ReadonlyArray<Part>, span: { readonly from: number; readonly to: number }): number {
  for (let i = span.from + 1; i < span.to; i += 1) {
    const part = parts[i]
    if (marked(part)) i = endOf(parts, i) - 1
    else if (part.kind === "text" && part.text.trim() !== "") return i
  }
  return -1
}

function holdsMarked(parts: ReadonlyArray<Part>, span: { readonly from: number; readonly to: number }): boolean {
  return parts.slice(span.from + 1, span.to).some(marked)
}

/** @throws {never} */
export function wordsOf(html: string, token: string): string | undefined {
  const parts = parse(html)
  const span = spanOf(parts, token)
  if (span === undefined) return undefined
  const at = wordsAt(parts, span)
  const part = at < 0 ? undefined : parts[at]
  return part?.kind === "text" ? decodeEntities(part.text).replace(/\s+/g, " ").trim() : ""
}

/** @throws {never} */
export function withWords(html: string, token: string, words: string): string | undefined {
  const parts = parse(html)
  const span = spanOf(parts, token)
  if (span === undefined) return undefined
  const text: Part = { kind: "text", text: escapeText(words) }
  const at = wordsAt(parts, span)
  if (at >= 0) return serialise(parts.map((part, i) => (i === at ? text : part)))
  const start = parts[span.from]
  if (start.kind !== "open" || leaves(start) || holdsMarked(parts, span)) return undefined
  return serialise([...parts.slice(0, span.from + 1), text, ...parts.slice(span.from + 1)])
}

/** @throws {never} */
export function without(html: string, token: string): string | undefined {
  const parts = parse(html)
  const span = spanOf(parts, token)
  if (span === undefined) return undefined
  return serialise([...parts.slice(0, span.from), ...parts.slice(span.to)])
}

const kinds: ReadonlyArray<readonly [ReadonlyArray<string>, string]> = [
  [["button"], "button"], [["h1", "h2", "h3", "h4", "h5", "h6"], "heading"], [["a"], "link"], [["img"], "picture"],
  [["input", "select", "textarea", "label"], "field"], [["ul", "ol"], "list"], [["header", "nav"], "bar"], [["form"], "form"],
]

/** @throws {never} */
export function describe(html: string): ReadonlyArray<Described> {
  const parts = parse(html)
  return parts.flatMap((part): ReadonlyArray<Described> => {
    if (part.kind !== "open" && part.kind !== "raw") return []
    const token = elOf(part.attrs)
    if (token === undefined) return []
    const span = spanOf(parts, token)
    const at = span === undefined ? -1 : wordsAt(parts, span)
    const text = at < 0 ? "" : (parts[at] as { readonly text: string }).text
    const words = decodeEntities(text).replace(/\s+/g, " ").trim()
    const label = (attrOf(part.attrs, "data-label") ?? attrOf(part.attrs, "aria-label") ?? words).trim()
    return [{
      token,
      kind: attrOf(part.attrs, "data-kind") ?? kinds.find(([names]) => names.includes(part.name))?.[1] ?? "text",
      label: label.length > 44 ? `${label.slice(0, 40).trim()}…` : label,
      words,
      to: attrOf(part.attrs, "data-to"),
    }]
  })
}
