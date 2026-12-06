// spec/web/index.md, "Story: Find and manage my projects"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/identity/index.md, "Story: Sign in and stay signed in"
// @vitest-environment happy-dom
import { assert, it } from "@effect/vitest"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, vi } from "vitest"
import { App } from "../src/App.tsx"
import { type ControlTwin, makeControlTwin } from "../src/dev/control.ts"
import { navigate } from "../src/location.ts"
import { appRuntime } from "../src/runtime.vibe"

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const cleanups: Array<() => Promise<void>> = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
  window.localStorage.clear()
})

const wait = { timeout: 4000 }

function open(twin: ControlTwin, at: string) {
  const errors: Array<string> = []
  const consoleTarget = Reflect.get(globalThis, "console") as { error: (...args: ReadonlyArray<unknown>) => void }
  const spy = vi.spyOn(consoleTarget, "error").mockImplementation((...args: ReadonlyArray<unknown>) => {
    const joined = args.map(String).join(" ")
    if (!joined.includes("not wrapped in act")) errors.push(joined)
  })
  const runtime = appRuntime({ fetch: twin.fetch, initialBackoffMs: 10, maxBackoffMs: 25, storage: () => window.localStorage })
  navigate(at, { replace: true })
  const host = document.createElement("div")
  document.body.append(host)
  const root = createRoot(host)
  act(() => root.render(<App runtime={runtime} />))
  let closed = false
  const close = async () => {
    if (closed) return
    closed = true
    act(() => root.unmount())
    host.remove()
    await runtime.dispose()
    spy.mockRestore()
    assert.deepStrictEqual(errors, [])
  }
  cleanups.push(close)
  return close
}

const text = () => document.body.textContent ?? ""
const shows = (words: string) => vi.waitFor(() => assert.include(text(), words), wait)
const hides = (words: string) => vi.waitFor(() => assert.notInclude(text(), words), wait)
const lands = (path: RegExp | string) => vi.waitFor(() => (typeof path === "string" ? assert.strictEqual(window.location.pathname, path) : assert.match(window.location.pathname, path)), wait)

const find = <E extends HTMLElement>(selector: string, label: string) =>
  vi.waitFor(() => [...document.querySelectorAll<E>(selector)].find((el) => el.getAttribute("aria-label") === label || el.textContent?.trim() === label) ?? assert.fail(`no ${selector} "${label}"`), wait)

const click = async (selector: string, label: string) => {
  const el = await find(selector, label)
  act(() => el.click())
}

const type = async (selector: string, value: string) => {
  const el = await vi.waitFor(() => document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector) ?? assert.fail(`no field ${selector}`), wait)
  act(() => {
    Reflect.set(el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value", value, el)
    el.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

const cardNames = () => [...document.querySelectorAll("main ul li")].map((li) => li.querySelector("a, span")?.textContent?.trim())

it('Keep my projects in order (spec/web/index.md, "Story: Find and manage my projects"; spec/projects/index.md, "Story: Start a project from a prompt")', async () => {
  const twin = makeControlTwin()
  const prompt = "A booking page for my yoga studio with class passes"

  const signedOut = open(twin, "/")
  await shows("What do you want to make?")
  await type('textarea[aria-label="What do you want to make?"]', prompt)
  await click("button", "Start")
  await lands("/signin")
  await shows(prompt)
  await type('input[aria-label="Email"]', "mara@example.com")
  await click("button", "Email me a link")
  await shows("Check your email")
  await signedOut()

  twin.openLink("mara@example.com")
  const signedIn = open(twin, "/projects")
  await lands(/^\/p\/prj_[0-9A-Z]{26}\/design$/)
  await vi.waitFor(() => assert.strictEqual(twin.projects()[0]?.phase, "Active"), wait)
  const first = twin.projects()[0] ?? assert.fail("the kept prompt made no project")
  assert.deepStrictEqual({ count: twin.projects().length, prompt: first.prompt, phase: first.phase, at: window.location.pathname }, { count: 1, prompt, phase: "Active", at: `/p/${first.project}/design` })
  await shows(first.name)
  await shows("No screens yet")
  assert.strictEqual(window.localStorage.getItem("slop.web"), JSON.stringify({ kept: "", making: "" }))

  await click("a", "slop.tech, your projects")
  await lands("/projects")
  await shows(first.name)
  await click("button", "New project")
  await type("#new-name", "Recipe box")
  await click("button", "Create")
  await lands(/^\/p\/prj_[0-9A-Z]{26}\/design$/)
  await shows("Recipe box")
  await click("a", "Stories")
  await shows("No stories yet")

  await click("a", "slop.tech, your projects")
  await vi.waitFor(() => assert.deepStrictEqual(cardNames(), ["Recipe box", first.name]), wait)
  await click("button", "Recipe box, more")
  await click("button", "Rename")
  await type("#rename-name", "Recipe card box")
  await click('button[type="submit"]', "Rename")
  await shows("Renamed to Recipe card box")

  await click("button", "Recipe card box, more")
  await click('button[role="menuitem"]', "Delete")
  await shows("Its links, its preview and its published app stop working straight away.")
  await shows("You can bring it back from Deleted for 30 days.")
  await click('button[type="submit"]', "Delete")
  await shows("Recipe card box is in Deleted")
  await vi.waitFor(() => assert.deepStrictEqual(cardNames(), [first.name]), wait)

  await click("a", "Deleted")
  await lands("/projects/deleted")
  await shows("Gone for good in 30 days")
  const deleted = twin.projects().find((p) => p.name === "Recipe card box") ?? assert.fail("no deleted project")
  act(() => navigate(`/p/${deleted.project}/design`))
  await lands("/projects")
  await shows("Recipe card box not found")
  act(() => navigate("/p/prj_00000000000000000000000000/design"))
  await lands("/projects")
  await shows("Project not found")
  await click("a", "Deleted")
  await click("button", "Restore Recipe card box")
  await shows("Recipe card box is back in My projects")
  await hides("Gone for good in 30 days")
  await click("a", "My projects")
  await vi.waitFor(() => assert.deepStrictEqual(cardNames(), ["Recipe card box", first.name]), wait)
  assert.deepStrictEqual(twin.tools(), ["projects_create", "projects_create", "projects_rename", "projects_remove", "projects_restore"])

  twin.failNextList(503)
  act(() => navigate(`/p/${first.project}/design`))
  await shows("Your projects did not load. Check your connection and retry.")
  await click("button", "Retry")
  await shows("No screens yet")
  await signedIn()

  window.localStorage.setItem("slop.web", JSON.stringify({ kept: prompt, making: "prj_00000000000000000000000001" }))
  open(twin, "/")
  await type('textarea[aria-label="What do you want to make?"]', "A recipe swap for my book club")
  await click("button", "Start")
  await shows("Your earlier prompt is still starting a project.")
  await click("button", "Let it go and start this one")
  await lands(/^\/p\/prj_[0-9A-Z]{26}\/design$/)
  await shows("A recipe swap for my book")
  assert.strictEqual(twin.projects().length, 3)
}, 30_000)
