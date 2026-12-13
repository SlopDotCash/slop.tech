// spec/projects/index.md, "Story: Start a project from a prompt"; spec/checks/index.md, "Story: Check every change"
import { Suspense, useState } from "react"
import { createRoot, type Root } from "react-dom/client"
import { ModelPickerView } from "../../apps/web/src/ModelPicker.tsx"
import brand from "../../apps/web/public/icon.svg?inline"
import { spine } from "../../apps/web/src/routes.ts"
import { modelName, previewLocation, type PreviewPoint, resolveChecks, type CheckStage, type DiffFile, type ResolvedPreview } from "../../apps/web/src/screens/chat/chatFrames.ts"
import { InspectionPanel, type InspectionTab } from "../../apps/web/src/screens/chat/InspectionPanel.tsx"
import { CheckpointFiles } from "../../apps/web/src/screens/chat/CheckpointFiles.tsx"
import Guest from "../../apps/web/src/screens/guest/Guest.tsx"
import { Assembly } from "../../apps/web/src/screens/public/Assembly.tsx"
import { Showcase } from "../../apps/web/src/screens/public/Showcase.tsx"
import "../../apps/web/src/main.css"

export { modelName, spine }

declare const VC: { act: (action: string, data: Record<string, string>) => void; render: () => void }
export const sampleEdits = {
  note: "Keep table headings visible while scrolling",
  files: [{ path: "src/styles.css", content: "thead { position: sticky; top: 0; }" }],
}

interface Run {
  stages: readonly (readonly [string, CheckStage["state"], number, string?])[]
  state: "ok" | "fail" | "run" | "off"
  trigger: string
  secs: number
}

const result = { ok: "Passed", fail: "Failed", run: "Running", off: "Cancelled" } as const

export function inspect(run: Run | undefined, preview: ResolvedPreview, diffFiles: DiffFile[], mark?: (label: string) => void) {
  const checks = resolveChecks(run && {
    stages: run.stages.map(([name, state, secs, log]) => ({ name, label: name, state, secs, log })),
    result: result[run.state],
    trigger: run.trigger === "merge" ? "Merge" : "Push",
    position: 0, reused: 0, billed: run.secs, shows: "NoEvidence", opened: false,
  })
  return { checks, diffFiles, preview, isWorking: run?.state === "run", onPoint: mark && ((point: PreviewPoint) => mark(previewLocation(point))) }
}

function Inspector({ data }: { data: ReturnType<typeof inspect> }) {
  const [tab, change] = useState<InspectionTab>("checks")
  return <InspectionPanel {...data} tab={tab} onTabChange={change} />
}

const guest = new URLSearchParams(location.search).get("example")

export function openExample() {
  if (guest !== "feed" && guest !== "cash" && guest !== "operator") return false
  const target = document.getElementById("app")
  if (!target) return false
  document.querySelector("#simulation")?.remove()
  createRoot(target).render(<Suspense><Guest project={guest} /></Suspense>)
  return true
}

const shared = new CSSStyleSheet()
shared.replaceSync(document.querySelector("#components")?.textContent ?? "")
class Studio extends HTMLElement {
  private root?: Root
  private objectUrl?: string
  private scene?: string
  get value() {
    return this.getAttribute("value") === "High" ? "High" : "Normal"
  }
  private renderModel() {
    const below = this.getAttribute("side") === "bottom"
    const disabled = this.closest("fieldset:disabled") !== null
    this.root?.render(<ModelPickerView side={below ? "bottom" : "top"} align={below ? "end" : "start"} tier={this.value} disabled={disabled} quotes="offline" onChange={(tier) => {
      this.setAttribute("value", tier)
      this.dispatchEvent(new Event("input", { bubbles: true }))
      this.renderModel()
    }} />)
  }
  preview(scene: string) {
    if (this.objectUrl && this.scene === scene) return this.objectUrl
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl)
    this.scene = scene
    const css = [...document.querySelectorAll("style")].map((sheet) => sheet.textContent).join("\n")
    const source = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'"><style>${css}</style>${scene}`
    this.objectUrl = URL.createObjectURL(new Blob([source], { type: "text/html" }))
    return this.objectUrl
  }
  connectedCallback() {
    const shadow = this.shadowRoot ?? this.attachShadow({ mode: "open" })
    shadow.adoptedStyleSheets = [shared]
    this.root = createRoot(shadow)
    switch (this.getAttribute("view")) {
      case "checkpoint": {
        const { branch, revision, thread } = this.dataset
        if (!branch || !revision || !thread) return
        return this.root.render(<CheckpointFiles branch={branch} revision={revision} edits={sampleEdits} saving={false}
          apply={() => {
            VC.act("thread-apply-edits", { thread, revision })
            VC.render()
          }} />)
      }
      case "model": return this.renderModel()
      case "brand": return this.root.render(<img src={brand} width={32} height={32} alt="" />)
      case "assembly": return this.root.render(<Assembly />)
      case "showcase": return this.root.render(
        <div className="flex flex-col gap-16 md:gap-24" ref={(view) => {
          if (view && location.hash === "#home?at=made") view.querySelector("#made")?.scrollIntoView()
        }} onClickCapture={(event) => {
          if (!(event.target instanceof Element)) return
          const link = event.target.closest("a")
          if (!link || link.target) return
          event.preventDefault()
          const href = link.getAttribute("href")
          if (href === "/pricing") location.hash = "pricing"
          else if (href?.startsWith("/examples/")) {
            location.href = location.protocol === "file:" ? "https://slop.tech" + href : "?example=" + href.slice(10)
          }
        }}>
          <Showcase />
        </div>,
      )
    }
  }
  set inspection(data: ReturnType<typeof inspect>) {
    this.root?.render(<Inspector data={data} />)
  }
  disconnectedCallback() {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl)
    this.root?.unmount()
    this.root = undefined
    this.objectUrl = undefined
  }
}
customElements.define("slop-studio", Studio)

const panel = 'slop-studio[data-inspection], slop-studio[view="model"]'

function keepPanel(root: HTMLElement, current: Element, next: Element): boolean {
  const parent = current.parentElement
  const incoming = next.parentNode
  if (!parent || !incoming || current.tagName !== next.tagName) return false
  if (parent === root) {
    if (next.parentElement) return false
  } else if (!next.parentElement || !keepPanel(root, parent, next.parentElement)) return false
  for (const name of current.getAttributeNames()) if (!next.hasAttribute(name)) current.removeAttribute(name)
  for (const { name, value } of Array.from(next.attributes)) {
    if (current.getAttribute(name) !== value) current.setAttribute(name, value)
  }
  if (parent === root) return true
  const siblings = Array.from(incoming.childNodes)
  const index = siblings.indexOf(next)
  while (current.previousSibling) current.previousSibling.remove()
  while (current.nextSibling) current.nextSibling.remove()
  current.before(...siblings.slice(0, index))
  current.after(...siblings.slice(index + 1))
  return true
}

export function paint(root: HTMLElement, markup: string) {
  if (!root.querySelector(panel)) {
    root.innerHTML = markup
    return
  }
  const template = document.createElement("template")
  template.innerHTML = markup
  const sections = Array.from(root.childNodes)
  const incoming = Array.from(template.content.childNodes)
  for (const [index, section] of incoming.entries()) {
    const current = sections[index]
    if (!current) {
      root.append(section)
      continue
    }
    const previous = current instanceof Element && current.querySelector(panel)
    const next = section instanceof Element && section.querySelector(panel)
    if (previous && next && previous.isEqualNode(next) && !!previous.closest("fieldset[disabled]") === !!next.closest("fieldset[disabled]") &&
        keepPanel(root, previous, next)) continue
    current.replaceWith(section)
  }
  for (const obsolete of sections.slice(incoming.length)) obsolete.remove()
}
