// spec/web/index.md, "Story: Work on the design on its canvas"; spec/web/index.md, "Only Comment picks a part, and a part is picked on the screen shown"
export interface FrameSetup {
  readonly channel: string
  readonly mode: "Use" | "Comment"
  readonly picked: number
  readonly editing: number
  readonly marks: ReadonlyArray<readonly [number, string]>
  readonly screens: ReadonlyArray<readonly [number, string]>
}

export type FromFrame =
  | { readonly kind: "pick"; readonly element: number; readonly box: Box | undefined }
  | { readonly kind: "go"; readonly screen: number }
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
    case "go": {
      const screen = count(data.screen)
      return screen === undefined ? undefined : { kind: "go", screen }
    }
    case "edited": {
      const element = count(data.element)
      return element === undefined || typeof data.words !== "string" ? undefined : { kind: "edited", element, words: data.words }
    }
    case "cancel":
    case "undo":
    case "redo":
      return { kind: data.kind }
    default:
      return undefined
  }
}

export function bridge(win: Window) {
  const doc = win.document
  const meta = doc.querySelector('meta[name="slop-bridge"]')
  const setup = JSON.parse(meta?.getAttribute("content") ?? "{}") as FrameSetup
  const post = (message: Record<string, unknown>) => win.parent.postMessage({ channel: setup.channel, ...message }, "*")
  const isNode = (target: EventTarget): target is Node => "nodeType" in target
  const isText = (node: Node): node is Text => node.nodeType === Node.TEXT_NODE
  const isElement = (node: Node): node is Element => node.nodeType === Node.ELEMENT_NODE
  const nearest = (target: EventTarget | null, selector: string) => (target !== null && isNode(target) && isElement(target) ? target.closest<HTMLElement>(selector) : null)
  const elementOf = (node: HTMLElement | null) => (node === null ? 0 : Number(node.getAttribute("data-el")) || 0)
  const boxAt = (node: HTMLElement) => {
    const r = node.getBoundingClientRect()
    return { x: r.left, y: r.top, width: r.width, height: r.height }
  }
  const words = (node: HTMLElement) => (node.textContent ?? "").replace(/\s+/g, " ").trim()
  for (const [element, numbers] of setup.marks) doc.querySelector(`[data-el="${element}"]`)?.setAttribute("data-slop-marks", numbers)
  doc.querySelector(`[data-el="${setup.picked}"]`)?.setAttribute("data-slop-picked", "")
  doc.documentElement.setAttribute("data-slop-mode", setup.mode)
  const ownWords = (node: Node): Text | undefined => {
    for (const child of node.childNodes) {
      if (isText(child) && (child.textContent ?? "").trim() !== "") return child
      const inner = isElement(child) && !child.hasAttribute("data-el") ? ownWords(child) : undefined
      if (inner !== undefined) return inner
    }
    return undefined
  }
  const text = ownWords(doc.querySelector(`[data-el="${setup.editing}"]`) ?? doc.createElement("template"))
  const editing = text === undefined ? null : doc.createElement("span")
  if (text !== undefined && editing !== null) {
    text.replaceWith(editing)
    editing.append(text)
    editing.setAttribute("contenteditable", "plaintext-only")
    editing.setAttribute("data-slop-editing", "")
    editing.focus()
    win.getSelection()?.selectAllChildren(editing)
    win.addEventListener("message", (event) => {
      const data: unknown = event.data
      if (typeof data === "object" && data !== null && "channel" in data && data.channel === setup.channel && "kind" in data && data.kind === "save") {
        post({ kind: "edited", element: setup.editing, words: words(editing) })
      }
    })
  }
  let hovered: HTMLElement | null = null
  doc.addEventListener("mouseover", (event) => {
    const next = setup.mode === "Comment" ? nearest(event.target, "[data-el]") : null
    if (next === hovered) return
    hovered?.removeAttribute("data-slop-hover")
    next?.setAttribute("data-slop-hover", "")
    hovered = next
  })
  doc.addEventListener("click", (event) => {
    if (editing !== null && nearest(event.target, "[data-slop-editing]") !== null) return
    if (setup.mode === "Comment") {
      event.preventDefault()
      const hit = nearest(event.target, "[data-el]")
      post({ kind: "pick", element: elementOf(hit), box: hit === null ? undefined : boxAt(hit) })
      return
    }
    if (nearest(event.target, "a[href], [data-to]") !== null) event.preventDefault()
    const to = nearest(event.target, "[data-to]")?.getAttribute("data-to")
    const screen = setup.screens.find(([id, name]) => String(id) === to || name.toLowerCase() === to?.toLowerCase())
    if (screen !== undefined) post({ kind: "go", screen: screen[0] })
  }, true)
  doc.addEventListener("submit", (event) => event.preventDefault(), true)
  doc.addEventListener("keydown", (event) => {
    if (editing !== null && event.target === editing) {
      if (event.key === "Enter") {
        event.preventDefault()
        post({ kind: "edited", element: setup.editing, words: words(editing) })
      }
      if (event.key === "Escape") post({ kind: "cancel" })
      return
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
      event.preventDefault()
      post({ kind: event.shiftKey ? "redo" : "undo" })
      return
    }
    if (event.key === "Escape" && setup.mode === "Comment") post({ kind: "pick", element: 0, box: undefined })
    if ((event.key === "Enter" || event.key === " ") && setup.mode === "Comment") {
      const hit = nearest(event.target, "[data-el]")
      if (hit === null) return
      event.preventDefault()
      post({ kind: "pick", element: elementOf(hit), box: boxAt(hit) })
    }
  })
  if (setup.mode === "Comment") for (const node of doc.querySelectorAll("[data-el]")) node.setAttribute("tabindex", "0")
}

const frameStyle = `
[data-slop-mode="Comment"] [data-el] { cursor: pointer; }
[data-slop-hover] { outline: 1px dashed Highlight; outline-offset: 2px; }
[data-slop-picked] { outline: 2px solid Highlight; outline-offset: 2px; }
[data-slop-editing] { outline: 2px dashed Highlight; outline-offset: 2px; }
[data-slop-marks] { position: relative; }
[data-slop-marks]::after { content: attr(data-slop-marks); position: absolute; top: -0.6rem; right: -0.6rem; min-width: 1.1rem; height: 1.1rem; padding: 0 0.25rem; border-radius: 1rem 1rem 1rem 0.2rem; background: Highlight; color: HighlightText; font: 600 0.65rem/1.1rem system-ui, sans-serif; text-align: center; }
`

const policy = "default-src 'none'; img-src data: https:; font-src data: https:; style-src 'unsafe-inline' https:; script-src 'unsafe-inline'"

const escapeAttr = (text: string) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")

export function frameDocument(html: string, setup: FrameSetup): string {
  return [
    "<!doctype html>",
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${policy}">`,
    `<meta name="slop-bridge" content="${escapeAttr(JSON.stringify(setup))}">`,
    `<style>${frameStyle}</style>`,
    html,
    `<script>(${bridge.toString()})(window)</script>`,
  ].join("\n")
}
