// spec/web/index.md, "Story: Find and manage my projects"; spec/identity/index.md, "Story: Sign in and stay signed in"
import { actions, always } from "@antithesishq/bombadil"
import { type ActionTemplate, extract } from "@antithesishq/bombadil/browser"

export * from "@antithesishq/bombadil/browser/defaults"

export const phoneAndDesktop = actions<ActionTemplate>(() => [
  { SetViewport: { width: 400, height: 860 } },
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
  return { settled: true, ok: state.document.querySelector("header") !== null && heading.length > 0 }
})

export const noNavigationRail = always(() => !railState.current)
export const validRouteAndDocumentTitle = always(() => routeState.current)
export const accessibleLandmarksAndHeading = always(() => !landmarksState.current.settled || landmarksState.current.ok)
