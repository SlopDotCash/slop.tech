// spec/web/index.md, "Story: Work on the design on its canvas"; spec/web/index.md, "Only Comment picks a part"; spec/web/index.md, "A step lights the parts linked to it, and each part it lights names that step when picked"
export interface FrameView {
  readonly mode: "Use" | "Comment"
  readonly picked: number
  readonly editing: number
  readonly marks: ReadonlyArray<readonly [number, string]>
  readonly lit: ReadonlyArray<number>
}

export type FromFrame =
  | { readonly kind: "ready" }
  | { readonly kind: "pick"; readonly element: number; readonly box: Box | undefined }
  | { readonly kind: "go"; readonly to: string }
  | { readonly kind: "edited"; readonly element: number; readonly words: string }
  | { readonly kind: "cancel" }
  | { readonly kind: "undo" }
  | { readonly kind: "redo" }

export interface Box {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

const count = (value: unknown): number | undefined => (typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined)

const boxOf = (value: unknown): Box | undefined => {
  if (!isRecord(value)) return undefined
  const { x, y, width, height } = value
  return typeof x === "number" && typeof y === "number" && typeof width === "number" && typeof height === "number" ? { x, y, width, height } : undefined
}

export function fromFrame(data: unknown, channel: string): FromFrame | undefined {
  if (!isRecord(data) || data.channel !== channel) return undefined
  switch (data.kind) {
    case "pick": {
      const element = count(data.element)
      return element === undefined ? undefined : { kind: "pick", element, box: boxOf(data.box) }
    }
    case "go":
      return typeof data.to === "string" ? { kind: "go", to: data.to } : undefined
    case "edited": {
      const element = count(data.element)
      return element === undefined || typeof data.words !== "string" ? undefined : { kind: "edited", element, words: data.words }
    }
    case "ready":
    case "cancel":
    case "undo":
    case "redo":
      return { kind: data.kind }
    default:
      return undefined
  }
}

export const toFrame = {
  view: (channel: string, view: string) => ({ channel, kind: "view", view }),
  save: (channel: string) => ({ channel, kind: "save" }),
}

export function bridge(win: Window, send = (message: Record<string, unknown>) => win.parent.postMessage(message, "*")) {
  const doc = win.document
  const channel = doc.querySelector('meta[name="slop-bridge"]')?.getAttribute("content") ?? ""
  const post = (message: Record<string, unknown>) => send({ channel, ...message })
  const isNode = (target: EventTarget): target is Node => "nodeType" in target
  const isText = (node: Node): node is Text => node.nodeType === Node.TEXT_NODE
  const isElement = (node: Node): node is Element => node.nodeType === Node.ELEMENT_NODE
  const nearest = (target: EventTarget | null, selector: string) => (target !== null && isNode(target) && isElement(target) ? target.closest<HTMLElement>(selector) : null)
  const part = (element: number) => (element === 0 ? null : doc.querySelector<HTMLElement>(`[data-el="${element}"]`))
  const elementOf = (node: HTMLElement | null) => (node === null ? 0 : Number(node.getAttribute("data-el")) || 0)
  const boxAt = (node: HTMLElement) => {
    const r = node.getBoundingClientRect()
    return { x: r.left, y: r.top, width: r.width, height: r.height }
  }
  const words = (node: HTMLElement) => (node.textContent ?? "").replace(/\s+/g, " ").trim()
  const ownWords = (node: Node): Text | undefined => {
    for (const child of node.childNodes) {
      if (isText(child) && (child.textContent ?? "").trim() !== "") return child
      const inner = isElement(child) && !child.hasAttribute("data-el") ? ownWords(child) : undefined
      if (inner !== undefined) return inner
    }
    return undefined
  }
  let view: FrameView = { mode: "Use", picked: 0, editing: 0, marks: [], lit: [] }
  let editing: { readonly element: number; readonly span: HTMLElement; readonly was: string; composing: boolean } | undefined
  const stopEditing = () => {
    if (editing === undefined) return
    editing.span.replaceWith(doc.createTextNode(editing.was))
    editing = undefined
  }
  const startEditing = (element: number) => {
    const node = part(element)
    const text = node === null ? undefined : ownWords(node)
    if (text === undefined) return
    const span = doc.createElement("span")
    text.replaceWith(span)
    span.append(text)
    span.setAttribute("contenteditable", "plaintext-only")
    span.setAttribute("data-slop-editing", "")
    const edit = { element, span, was: text.data, composing: false }
    editing = edit
    span.addEventListener("compositionstart", () => { edit.composing = true })
    span.addEventListener("compositionend", () => { edit.composing = false })
    span.focus()
    win.getSelection()?.selectAllChildren(span)
  }
  const show = (next: FrameView) => {
    for (const node of doc.querySelectorAll("[data-slop-picked], [data-slop-marks], [data-slop-lit]")) {
      node.removeAttribute("data-slop-picked")
      node.removeAttribute("data-slop-marks")
      node.removeAttribute("data-slop-lit")
    }
    for (const element of next.lit) part(element)?.setAttribute("data-slop-lit", "")
    for (const [element, numbers] of next.marks) part(element)?.setAttribute("data-slop-marks", numbers)
    part(next.picked)?.setAttribute("data-slop-picked", "")
    if (next.mode !== view.mode || !doc.documentElement.hasAttribute("data-slop-mode")) {
      for (const node of doc.querySelectorAll("[data-el]")) {
        if (next.mode === "Comment") node.setAttribute("tabindex", "0")
        else node.removeAttribute("tabindex")
      }
      doc.querySelector("[data-slop-hover]")?.removeAttribute("data-slop-hover")
    }
    if (editing?.element !== next.editing) {
      stopEditing()
      startEditing(next.editing)
    }
    doc.documentElement.setAttribute("data-slop-mode", next.mode)
    view = next
  }
  win.addEventListener("message", (event) => {
    const data: unknown = event.data
    if (event.source !== win.parent || typeof data !== "object" || data === null || !("channel" in data) || data.channel !== channel || !("kind" in data)) return
    if (data.kind === "view" && "view" in data && typeof data.view === "string") show(JSON.parse(data.view) as FrameView)
    if (data.kind === "save" && editing !== undefined && !editing.composing) post({ kind: "edited", element: editing.element, words: words(editing.span) })
  })
  let hovered: HTMLElement | null = null
  doc.addEventListener("mouseover", (event) => {
    const next = view.mode === "Comment" ? nearest(event.target, "[data-el]") : null
    if (next === hovered) return
    hovered?.removeAttribute("data-slop-hover")
    next?.setAttribute("data-slop-hover", "")
    hovered = next
  })
  doc.addEventListener("click", (event) => {
    if (editing !== undefined && nearest(event.target, "[data-slop-editing]") !== null) return
    if (view.mode === "Comment") {
      event.preventDefault()
      const hit = nearest(event.target, "[data-el]")
      post({ kind: "pick", element: elementOf(hit), box: hit === null ? undefined : boxAt(hit) })
      return
    }
    if (nearest(event.target, "a[href], [data-to]") !== null) event.preventDefault()
    const to = nearest(event.target, "[data-to]")?.getAttribute("data-to")
    if (to !== null && to !== undefined) post({ kind: "go", to })
  }, true)
  doc.addEventListener("submit", (event) => event.preventDefault(), true)
  doc.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.isComposing || editing?.composing || event.keyCode === 229) return
    if (editing !== undefined && nearest(event.target, "[data-slop-editing]") === editing.span) {
      if (event.key === "Enter") {
        event.preventDefault()
        post({ kind: "edited", element: editing.element, words: words(editing.span) })
      }
      if (event.key === "Escape") post({ kind: "cancel" })
      return
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
      if (nearest(event.target, "input, textarea, [contenteditable]") !== null) return
      event.preventDefault()
      post({ kind: event.shiftKey ? "redo" : "undo" })
      return
    }
    if (event.key === "Escape" && view.mode === "Comment") post({ kind: "pick", element: 0, box: undefined })
    if ((event.key === "Enter" || event.key === " ") && view.mode === "Comment") {
      const hit = nearest(event.target, "[data-el]")
      if (hit === null) return
      event.preventDefault()
      post({ kind: "pick", element: elementOf(hit), box: boxAt(hit) })
    }
  })
  post({ kind: "ready" })
}

const frameStyle = `
[data-slop-mode="Comment"] [data-el] { cursor: pointer; }
[data-slop-hover] { outline: 1px dashed Highlight; outline-offset: 2px; }
[data-slop-picked] { outline: 2px solid Highlight; outline-offset: 2px; }
[data-slop-lit] { outline: 2px solid Highlight; outline-offset: 2px; background: color-mix(in srgb, Highlight 12%, transparent); }
[data-slop-editing] { outline: 2px dashed Highlight; outline-offset: 2px; }
[data-slop-marks] { position: relative; }
[data-slop-marks]::after { content: attr(data-slop-marks); position: absolute; top: -0.6rem; right: -0.6rem; min-width: 1.1rem; height: 1.1rem; padding: 0 0.25rem; border-radius: 1rem 1rem 1rem 0.2rem; background: Highlight; color: HighlightText; font: 600 0.65rem/1.1rem system-ui, sans-serif; text-align: center; }
`

const escapeAttr = (text: string) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")

export function frameDocument(html: string, channel: string, nonce: string): string {
  const policy = `default-src 'none'; img-src data: https:; font-src data: https:; style-src 'unsafe-inline' https:; script-src 'nonce-${nonce}'`
  return [
    "<!doctype html>",
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${escapeAttr(policy)}">`,
    `<meta name="slop-bridge" content="${escapeAttr(channel)}">`,
    `<style>${frameStyle}</style>`,
    html,
    `<script nonce="${escapeAttr(nonce)}">(${bridge.toString()})(window)</script>`,
  ].join("\n")
}

export function litDocument(html: string, lit: ReadonlyArray<number>): string {
  const marked = html.replace(/ data-el="(\d+)"/g, (all: string, id: string) => (lit.includes(Number(id)) ? `${all} data-slop-lit` : all))
  return ["<!doctype html>", '<meta charset="utf-8">', `<style>${frameStyle}</style>`, marked].join("\n")
}
