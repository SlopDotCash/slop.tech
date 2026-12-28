// spec/projects/index.md, "Story: Start a project from a prompt"; spec/checks/index.md, "Story: Check every change"
import { WorkspaceOffer } from "@vc/billing"
import { Layer, ManagedRuntime, Schema } from "effect"
import type { ComponentProps, MouseEvent } from "react"
import { createRoot, type Root } from "react-dom/client"
import { ModelPickerView } from "../../apps/web/src/ModelPicker.tsx"
import brand from "../../apps/web/public/icon.svg?inline"
import { PreviewPicker } from "../../apps/web/src/screens/PreviewPicker.tsx"
import { WorkspaceTourOverview } from "../../apps/web/src/shell/WorkspaceTour.tsx"
import { requestedOffer, spine } from "../../apps/web/src/routes.ts"
import { modelName, previewLocation, type PreviewPoint, resolveChecks, type CheckStage, type ResolvedPreview } from "../../apps/web/src/screens/chat/chatFrames.ts"
import { CheckResults, ConnectionRequest, DesignPreview } from "../../apps/web/src/screens/chat/WorkProgress.tsx"
import { CheckpointFiles } from "../../apps/web/src/screens/chat/CheckpointFiles.tsx"
import Guest from "../../apps/web/src/screens/guest/Guest.tsx"
import { AgentMark } from "../../apps/web/src/screens/public/AgentMark.tsx"
import { agentLaunchers } from "../../apps/web/src/screens/public/agentLinks.ts"
import { Assembly } from "../../apps/web/src/screens/public/Assembly.tsx"
import { isUsage, type Usage } from "../../apps/web/src/screens/public/estimate.ts"
import { Pricing, UsageEstimator } from "../../apps/web/src/screens/public/Pricing.tsx"
import { Showcase } from "../../apps/web/src/screens/public/Showcase.tsx"
import "../../apps/web/src/main.css"

export { modelName, spine }
export { standardPoints } from "../../apps/web/src/screens/public/catalog.ts"
export { writeClipboard } from "@repo/ui"
export { storageNames } from "../../apps/web/src/screens/ship/frames.ts"
export {
  creditGrant, freeBuildSeconds, freePromptLimit, hourSeconds, includedPerBuilder,
  liveRegistrationLimitCents, liveRegistrationUsed, minimumTopUp, offerPrice, planPrice, pointUnits, trialGrant, trialLength, workspaceTiers,
} from "@vc/billing"
export { agentLaunchers }
const desktopAgents = agentLaunchers("", "").links.map((link) => link.id)

declare const VC: {
  act: (action: string, data: Record<string, string>) => void
  render: () => void
  go: (target: string) => void
  memberships: () => ReadonlyArray<unknown>
  openOffer: (offer: NonNullable<ReturnType<typeof requestedOffer>>) => void
}
export const sampleEdits = {
  note: "Keep table headings visible while scrolling",
  files: [{ path: "src/styles.css", content: "thead { position: sticky; top: 0; }" }],
}

interface Run {
  access?: CheckStage["access"]
  stages: readonly (readonly [string, CheckStage["state"], number, string?])[]
  state: "ok" | "fail" | "run" | "off"
  trigger: string
  secs: number
}

export { clean as cleanStoryTitle } from "../../apps/web/src/headings.ts"

const result = { ok: "Passed", fail: "Failed", run: "Running", off: "Cancelled" } as const

export function inspect(run: Run | undefined, preview: ResolvedPreview, previewVersion: string, mark?: (label: string) => void) {
  const checks = resolveChecks(run && {
    stages: run.stages.map(([name, state, secs, log]) => ({ name, label: name, state, secs, log })),
    result: result[run.state],
    trigger: run.trigger === "merge" ? "Merge" : "Push",
    position: 0, reused: 0, billed: run.secs, shows: "NoEvidence", opened: false,
  })
  const memberLink = new URL(location.href)
  memberLink.search = ""
  memberLink.hash = "build?run=" + encodeURIComponent(previewVersion)
  return { checks, access: run?.access, preview, registration: previewVersion, memberLink: memberLink.href,
    onPoint: mark && ((point: PreviewPoint) => mark(previewLocation(point))) }
}

type GuestProps = ComponentProps<typeof Guest>
let example: Pick<GuestProps, "project" | "runtime"> & { readonly root: Root } | undefined

export const viewingExample = () => example !== undefined

function visit(url: string) {
  history.pushState(null, "", url)
  openExample()
}

const navigation: NonNullable<GuestProps["navigation"]> = {
  GalleryLink: (props) => <a {...props} href="?#made" onClick={(event) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    visit("?#made")
  }} />,
  select: (id) => visit("?example=" + id),
}

function publicLink(event: MouseEvent<HTMLDivElement>) {
  if (!(event.target instanceof Element)) return
  const link = event.target.closest("a")
  if (!link || link.target) return
  event.preventDefault()
  const { pathname, search } = link
  if (pathname === "/start") {
    const offer = requestedOffer(new URLSearchParams(search))
    if (!offer) return
    const before = location.hash
    VC.openOffer(offer)
    if (location.hash === before) VC.render()
    else window.scrollTo(0, 0)
  } else if (pathname === "/" || pathname === "/signin" || pathname === "/pricing" || pathname === "/pricing/usage") {
    window.scrollTo(0, 0)
    VC.go(pathname === "/" ? "home" : pathname.slice(1) + search)
  } else if (pathname.startsWith("/examples/")) {
    if (location.protocol === "file:") window.open("https://slop.tech" + pathname, "_blank", "noopener")
    else navigation.select(pathname.slice("/examples/".length))
  }
}

function showSimulation(visible: boolean) {
  for (const style of document.querySelectorAll<HTMLStyleElement>("#simulation, #screens")) style.disabled = !visible
  for (const panel of document.querySelectorAll<HTMLElement>("#demo, #toasts")) panel.hidden = !visible
}

export function openExample() {
  const project = new URLSearchParams(location.search).get("example")
  if (project !== "feed" && project !== "cash" && project !== "operator") {
    if (example) {
      example.root.unmount()
      void example.runtime.dispose()
      example = undefined
      showSimulation(true)
      VC.render()
    }
    return false
  }
  if (project === example?.project) return true
  const target = document.getElementById("app")
  if (!target) return false
  if (!example) {
    target.replaceChildren()
    showSimulation(false)
    example = { root: createRoot(target), runtime: ManagedRuntime.make(Layer.empty), project }
  } else {
    example = { ...example, project }
  }
  example.root.render(<Guest key={project} project={project} runtime={example.runtime} navigation={navigation} />)
  return true
}

window.addEventListener("popstate", openExample)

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
  private renderPricing() {
    const viewer = this.hasAttribute("signed-in") ? { orgs: VC.memberships() } : undefined
    const cadence = this.getAttribute("cadence") === "year" ? "year" : "month"
    const estimate: unknown = history.state?.estimate
    const usage: unknown = history.state?.usage
    const update = (value: WorkspaceOffer["cadence"], kept?: { estimate: WorkspaceOffer; usage: Usage }) => {
      this.setAttribute("cadence", value)
      const path = location.hash.split("?")[0]
      history.replaceState({ ...history.state, ...kept }, "", path + (value === "year" ? "?cadence=year" : ""))
      this.renderPricing()
    }
    this.root?.render(
      <div onClickCapture={publicLink}>
        {this.getAttribute("view") === "pricing"
          ? <Pricing viewer={viewer} cadence={cadence} onCadence={update} />
          : <UsageEstimator viewer={viewer} cadence={cadence}
              estimate={Schema.is(WorkspaceOffer)(estimate) ? estimate : undefined}
              initialUsage={isUsage(usage) ? usage : undefined}
              onChange={(offer, next) => update(offer.cadence, { estimate: offer, usage: next })} />}
      </div>,
    )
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
      case "agent-mark": {
        const agent = desktopAgents.find((id) => id === this.dataset.agent)
        if (agent) this.root.render(<AgentMark agent={agent} />)
        return
      }
      case "tour": return this.root.render(<WorkspaceTourOverview />)
      case "review-picker": return this.root.render(
        <PreviewPicker label="Place a comment pin on the preview"
          onCancel={() => {
            VC.act("review-pin", {})
            VC.render()
          }}
          onPick={({ x, y }) => {
            VC.act("review-drop", { x: String(x), y: String(y) })
            VC.render()
          }} />
      )
      case "assembly": return this.root.render(<Assembly />)
      case "pricing":
      case "estimator": return this.renderPricing()
      case "showcase": return this.root.render(
        <div className="flex flex-col gap-16 md:gap-24" ref={(view) => {
          if (location.hash !== "#home?at=made") return
          const gallery = view?.querySelector<HTMLElement>("#made")
          gallery?.focus({ preventScroll: true })
          gallery?.scrollIntoView()
        }} onClickCapture={publicLink}>
          <Showcase />
        </div>,
      )
    }
  }
  set inspection({ checks, access, ...design }: ReturnType<typeof inspect>) {
    this.root?.render(
      <div className="flex min-w-0 flex-col gap-4">
        {access ? <ConnectionRequest request={access} /> : null}
        <CheckResults checks={checks} />
        {design.preview.state === "Live" ? <DesignPreview {...design} onRefresh={() => {
          this.scene = undefined
          VC.render()
        }} /> : null}
      </div>,
    )
  }
  disconnectedCallback() {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl)
    this.root?.unmount()
    this.root = undefined
    this.objectUrl = undefined
  }
}
customElements.define("slop-studio", Studio)

const panel = 'slop-studio[data-inspection], slop-studio[view="model"], slop-studio[view="pricing"], slop-studio[view="estimator"]'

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
