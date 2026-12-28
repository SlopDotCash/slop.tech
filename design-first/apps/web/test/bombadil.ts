// spec/web/index.md, "Story: Find and manage my projects"; spec/identity/index.md, "Story: Sign in and stay signed in"; spec/web/index.md, "Story: Work on the design on its canvas"; spec/web/index.md, "With Advanced mode off, no advanced detail is shown, from a menu or from an address typed by hand"; spec/web/index.md, "The composer's chips are the open comments no send has taken, in the order they were made, and a chip whose part was deleted says so"; spec/web/index.md, "On a phone the project shows the chat or the tab's canvas, one at a time"; spec/web/index.md, "The size picker offers the sizes the plan sends at, and a size the plan does not allow is sent at Normal"
import { actions, always, eventually } from "@antithesishq/bombadil"
import { type ActionTemplate, extract } from "@antithesishq/bombadil/browser"

export * from "@antithesishq/bombadil/browser/defaults"

export const phoneAndDesktop = actions<ActionTemplate>(() => [
  { SetViewport: { width: 400, height: 860 } },
  { SetViewport: { width: 568, height: 320 } },
  { SetViewport: { width: 1360, height: 900 } },
])

const railState = extract((state) => {
  if (state.document.querySelector("aside") !== null) return true
  return [...state.document.querySelectorAll("nav")].some((nav) => {
    const box = nav.getBoundingClientRect()
    return box.height > box.width && box.height > 160
  })
})

const routeState = extract((state) => {
  const { protocol, pathname } = state.window.location
  const title = state.document.title.trim()
  const badSegment = /\/\/|\/(?:undefined|null|NaN)(?:\/|$)/.test(pathname)
  return (protocol === "http:" || protocol === "https:") && !badSegment && title.endsWith("slop.tech")
})

const landmarksState = extract((state) => {
  const main = state.document.querySelector("main")
  if (main === null) return { settled: false, ok: true }
  const heading = (state.document.querySelector("h1")?.textContent ?? "").trim()
  const hasContent = (main.textContent ?? "").trim().length > 0 || main.querySelector("button, a, input, textarea, iframe, [role='status'], [role='alert']") !== null
  return { settled: true, ok: state.document.querySelector("header") !== null && hasContent && heading.length > 0 }
})

const placeholders = ["Not implemented", "Coming soon", "[object Object]", "undefined · slop.tech", "NaN · slop.tech"]

const placeholderState = extract((state) => {
  const text = `${state.document.body?.innerText ?? ""} ${state.document.title}`
  return placeholders.some((needle) => text.includes(needle))
})

const canvasState = extract((state) => {
  const frame = state.document.querySelector<HTMLIFrameElement>("iframe[data-design-canvas]")
  if (frame === null) return true
  const sandbox = frame.getAttribute("sandbox") ?? ""
  return sandbox === "allow-scripts" && frame.contentDocument === null
})

const canvasSize = extract((state) => {
  const frame = state.document.querySelector("iframe[data-design-canvas]")
  if (frame === null || frame.getClientRects().length === 0) return true
  return frame.getBoundingClientRect().height >= 128
})

export const theDesignHasRoomToWork = always(() => canvasSize.current)

const chipState = extract((state) => {
  const project = /^\/p\/([^/]+)\//.exec(state.window.location.pathname)?.[1]
  const composer = state.document.querySelector('section[aria-label="Chat"][data-loaded]')
  if (project === undefined || composer === null || composer.querySelector("#chat-input") === null) return { settled: false, agree: true }
  const field = (value: unknown, key: string): unknown => (typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined)
  const listOf = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : [])
  let kept: unknown
  try {
    kept = JSON.parse(state.window.localStorage.getItem("slop.control-twin") ?? "null")
  } catch {
    kept = null
  }
  const shown = [...composer.querySelectorAll("li[data-comment]")].map((li) => Number(li.getAttribute("data-comment")))
  const talk = field(field(kept, "talks"), project)
  const turns = [...(field(talk, "busy") === true ? [field(talk, "current")] : []), ...listOf(field(talk, "queue"))]
  const taken = turns.flatMap((turn) => listOf(field(turn, "comments")))
  const comments = listOf(field(field(field(field(kept, "designs"), project), "state"), "comments"))
  const waiting = comments.filter((c) => field(c, "state") === "Open" && !taken.includes(field(c, "id"))).map((c) => field(c, "id"))
  return { settled: true, agree: shown.length === waiting.length && shown.every((id, at) => waiting[at] === id) }
})

export const noChipLeavesButBySendOrRemoval = always(eventually(() => !chipState.current.settled || chipState.current.agree).within(5, "seconds"))

const advancedState = extract((state) => {
  const shown = state.document.querySelector("[data-advanced]") !== null
  let kept: unknown
  try {
    kept = JSON.parse(state.window.localStorage.getItem("slop.control-twin") ?? "null")
  } catch {
    kept = null
  }
  if (typeof kept !== "object" || kept === null || !("person" in kept) || !("advanced" in kept)) return { on: false, shown }
  const person = kept.person
  const advanced = kept.advanced
  const id = typeof person === "object" && person !== null && "id" in person ? person.id : undefined
  const on = typeof id === "string" && typeof advanced === "object" && advanced !== null && id in advanced && Reflect.get(advanced, id) === true
  return { on, shown }
})

export const noAdvancedDetailWithTheSwitchOff = always(() => advancedState.current.on || !advancedState.current.shown)

const sidewaysState = extract((state) => state.document.documentElement.scrollWidth > state.window.innerWidth + 1)

const offscreenMenuState = extract((state) =>
  [...state.document.querySelectorAll('[role="menu"]')].some((menu) => {
    const box = menu.getBoundingClientRect()
    return box.height > 0 && (box.top < -1 || box.bottom > state.window.innerHeight + 1)
  }),
)

export const anOpenMenuIsOnScreen = always(() => !offscreenMenuState.current)

export const thePageNeverScrollsSideways = always(eventually(() => !sidewaysState.current).within(3, "seconds"))

export const noNavigationRail = always(() => !railState.current)
export const validRouteAndDocumentTitle = always(() => routeState.current)
export const accessibleLandmarksAndHeading = always(() => !landmarksState.current.settled || landmarksState.current.ok)
export const noBrokenPlaceholders = always(() => !placeholderState.current)
export const theDesignRunsWithoutTheAppsOrigin = always(() => canvasState.current)
