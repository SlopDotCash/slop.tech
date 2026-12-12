// spec/handoff/index.md, "Story: Connect the agent I already use"; spec/billing/index.md, "Story: Know what everything costs"; spec/identity/index.md, "Story: Work as a team"; spec/chat/index.md, "Story: See what is running"; spec/review/index.md, "Story: Share a prototype with a client"
import { always } from "@antithesishq/bombadil"
import { extract } from "@antithesishq/bombadil/browser"

export * from "@antithesishq/bombadil/browser/defaults"

const FORBIDDEN_PLACEHOLDERS = [
  "Not implemented",
  "Coming soon",
  "[object Object]",
  "undefined · slop.tech",
  "NaN · slop.tech",
] as const

const PROJECT_SPINE = ["Chat", "Plan", "Design", "Build", "Publish"] as const

const runtimeErrors = extract((state) => {
  const consoleErrors = state.console.filter((entry) => entry.level === "error").length
  return state.errors.uncaughtExceptions.length + consoleErrors
})

const routeState = extract((state) => {
  const { protocol, pathname } = state.window.location
  const title = state.document.title.trim()
  const badSegment = /\/\/|\/(?:undefined|null|NaN)(?:\/|$)/.test(pathname)
  const validProtocol = protocol === "http:" || protocol === "https:"
  return {
    valid: validProtocol && !badSegment && title.length > 0 && title.endsWith("slop.tech"),
  }
})

const landmarksState = extract((state) => {
  const root = state.document.getElementById("root")
  if (!root || root.childElementCount === 0) return { settled: false, ok: true }
  const main = state.document.querySelector("main")
  if (!main) return { settled: false, ok: true }
  const header = state.document.querySelector("header")
  const heading = state.document.querySelector("h1")
  const mainText = (main.textContent ?? "").trim()
  const hasMainContent = mainText.length > 0 || main.querySelector("button, a, input, textarea, [role='status'], [role='alert']") !== null
  const headingText = (heading?.textContent ?? "").trim()
  return {
    settled: true,
    ok: header !== null && hasMainContent && headingText.length > 0,
  }
})

const placeholderState = extract((state) => {
  if (state.document.querySelector("[data-outline]") !== null) return true
  const bodyText = state.document.body?.innerText ?? ""
  if (FORBIDDEN_PLACEHOLDERS.some((needle) => bodyText.includes(needle))) return true
  const headings = [...state.document.querySelectorAll("h1, h2")]
  return headings.some((el) => (el.textContent ?? "").trim() === "Outline")
})

const navConsistencyState = extract((state) => {
  const siteNav = state.document.querySelector('nav[aria-label="Site"]')
  const signedOut = siteNav !== null && [...siteNav.querySelectorAll("a")].some((a) => (a.textContent ?? "").trim() === "Sign in")
  const orgNavs = [...state.document.querySelectorAll('nav[aria-label="Organization"]')]
  const projectNavs = [...state.document.querySelectorAll('nav[aria-label="Project"], nav[aria-label="Project tabs"], nav[aria-label="Workspace"]')]

  if (signedOut && (orgNavs.length > 0 || projectNavs.length > 0)) {
    return { ok: false }
  }

  for (const projectNav of projectNavs) {
    const links = [...projectNav.querySelectorAll("a")]
    const labels = links.map((a) => (a.textContent ?? "").trim())
    const spineMatches = labels.length === PROJECT_SPINE.length && PROJECT_SPINE.every((expected, i) => labels[i] === expected)
    const activeCount = links.filter((a) => a.getAttribute("aria-current") === "page").length
    if (!spineMatches || activeCount > 1) return { ok: false }
  }

  for (const orgNav of orgNavs) {
    const links = [...orgNav.querySelectorAll("a")]
    const activeCount = links.filter((a) => a.getAttribute("aria-current") === "page").length
    const badHref = links.some((a) => (a.getAttribute("href") ?? "").trim().length === 0)
    if (activeCount > 1 || badHref) return { ok: false }

    const hasBillingLink = links.some((a) => (a.textContent ?? "").trim() === "Billing")
    const hasOrgLinks = links.length > 0
    if (hasOrgLinks && !hasBillingLink) {
      const topBarMeter = state.document.querySelector('header a[href$="/billing"]')
      if (topBarMeter !== null) return { ok: false }
    }
  }

  return { ok: true }
})

export const zeroPageAndConsoleErrors = always(() => runtimeErrors.current === 0)
export const validRouteAndDocumentTitle = always(() => routeState.current.valid)
export const accessibleLandmarksAndHeading = always(() => !landmarksState.current.settled || landmarksState.current.ok)
export const noBrokenOutlinePlaceholders = always(() => !placeholderState.current)
export const roleGatedNavConsistency = always(() => navConsistencyState.current.ok)
