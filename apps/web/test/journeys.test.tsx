// spec/web/index.md, "Story: Find and manage my projects"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/identity/index.md, "Story: Sign in and stay signed in"; spec/web/index.md, "Story: Work on the design on its canvas"; spec/web/index.md, "Story: Write the stories and link them to the design"; spec/design/index.md, "Story: Write a story by hand"; spec/design/index.md, "Story: Edit the design by hand"; spec/design/index.md, "Story: Delete an element and its story follows"; spec/design/index.md, "Story: Undo, redo and restore"; spec/design/index.md, "Story: Comment on an element"
// @vitest-environment happy-dom
import { assert, it } from "@effect/vitest"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, vi } from "vitest"
import { App } from "../src/App.tsx"
import { type ControlTwin, makeControlTwin } from "../src/dev/control.ts"
import { navigate } from "../src/location.ts"
import { appRuntime } from "../src/runtime.vibe"
import { bridge } from "../src/screens/project/bridge.ts"

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const cleanups: Array<() => Promise<void>> = []
const errors: Array<string> = []

beforeEach(() => {
  errors.length = 0
  vi.spyOn(Reflect.get(globalThis, "console") as { error: (...args: ReadonlyArray<unknown>) => void }, "error").mockImplementation((...args: ReadonlyArray<unknown>) => {
    const said = args.map(String).join(" ")
    if (!said.includes("not wrapped in act")) errors.push(said)
  })
})

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
  vi.restoreAllMocks()
  window.localStorage.clear()
  assert.deepStrictEqual(errors, [])
})

const wait = { timeout: 4000 }

function open(twin: ControlTwin, at: string) {
  const heard = (error: unknown) => {
    errors.push(String(error))
  }
  const runtime = appRuntime({ fetch: twin.fetch, initialBackoffMs: 10, maxBackoffMs: 25, storage: () => window.localStorage })
  navigate(at, { replace: true })
  const host = document.createElement("div")
  document.body.append(host)
  const root = createRoot(host, { onUncaughtError: heard, onCaughtError: heard, onRecoverableError: heard })
  act(() => root.render(<App runtime={runtime} />))
  let closed = false
  const close = async () => {
    if (closed) return
    closed = true
    act(() => root.unmount())
    host.remove()
    await runtime.dispose()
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

const emptyDesign = "Say what you want to make in the chat. Your design appears here."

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
  await shows(emptyDesign)
  assert.strictEqual(window.localStorage.getItem("slop.web"), JSON.stringify({ kept: "", making: "", switched: false }))

  await click("a", "slop.tech, your projects")
  await lands("/projects")
  await shows(first.name)
  await click("button", "New project")
  await type("#new-prompt", "Recipe box")
  await click("button", "Create project")
  await lands(/^\/p\/prj_[0-9A-Z]{26}\/design$/)
  await shows("Recipe box")
  await click("button", "Recipe box, project menu")
  await click('[role="menuitem"]', "Rename")
  await type("#rename-name", "Recipe card box")
  await click('button[type="submit"]', "Rename")
  await shows("Renamed to Recipe card box")
  await click("a", "Stories")
  await shows("No stories yet")

  await click("a", "slop.tech, your projects")
  await vi.waitFor(() => assert.deepStrictEqual(cardNames(), ["Recipe card box", first.name]), wait)
  await click("button", "Recipe card box, more")
  await click('button[role="menuitem"]', "Rename")
  await type("#rename-name", "Recipe cards")
  await click('button[type="submit"]', "Rename")
  await shows("Renamed to Recipe cards")
  await vi.waitFor(() => assert.deepStrictEqual(cardNames(), ["Recipe cards", first.name]), wait)
  await click("button", "Recipe cards, more")
  await click('button[role="menuitem"]', "Delete")
  await shows("Its links, its preview and its published app stop working straight away.")
  await shows("You can bring it back from Deleted for 30 days.")
  await click('button[type="submit"]', "Delete")
  await shows("Recipe cards is in Deleted")
  await vi.waitFor(() => assert.deepStrictEqual(cardNames(), [first.name]), wait)

  await click("a", "Deleted")
  await lands("/projects/deleted")
  await shows("Gone for good in 30 days")
  const deleted = twin.projects().find((p) => p.name === "Recipe cards") ?? assert.fail("no deleted project")
  act(() => navigate(`/p/${deleted.project}/design`))
  await lands("/projects/deleted")
  await shows("Recipe cards is in Deleted")
  act(() => navigate("/p/prj_00000000000000000000000000/design"))
  await lands("/projects")
  await shows("Project not found")
  await click("a", "Deleted")
  await click("button", "Restore Recipe cards")
  await shows("Recipe cards is back in My projects")
  await hides("Gone for good in 30 days")
  await click("a", "My projects")
  await vi.waitFor(() => assert.deepStrictEqual(cardNames(), ["Recipe cards", first.name]), wait)
  assert.deepStrictEqual(twin.tools(), ["projects_create", "projects_create", "projects_rename", "projects_rename", "projects_remove", "projects_restore"])

  twin.failNextList(503)
  act(() => navigate(`/p/${first.project}/design`))
  await shows("Your projects did not load. Check your connection and retry.")
  await click("button", "Retry")
  await shows(emptyDesign)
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

const shop = {
  screens: [
    { name: "Home", html: `<main data-el="main"><h1 data-el="title">Plant shop</h1><p data-el="intro">Fresh plants every week</p><button data-el="signup" data-to="Sign up">Sign up</button></main>` },
    { name: "Sign up", html: `<main data-el="main"><h1 data-el="title">Join us</h1><button data-el="join">Join</button></main>` },
  ],
  stories: [{
    title: "Join",
    purpose: "As a shopper I want to sign up so that I hear about new plants",
    behind: false,
    steps: [
      { text: "Open sign up", screen: "Home", elements: ["signup"] },
      { text: "Join the shop", screen: "Sign up", elements: ["join"] },
    ],
  }],
  removed: [],
  comments: [],
  summary: "made the shop",
}

async function startShop(email: string) {
  const twin = makeControlTwin({ firstTurn: () => shop })
  await twin.fetch("/auth/sign-in/magic-link", { method: "POST", body: JSON.stringify({ email }) })
  twin.openLink(email)
  const close = open(twin, "/projects")
  await click("button", "New project")
  await type("#new-prompt", "A small shop that sells house plants")
  await click("button", "Create project")
  await lands(/^\/p\/prj_[0-9A-Z]{26}\/design$/)
  return { twin, close, at: window.location.pathname }
}

const bridged = new WeakSet<Document>()

const canvas = () =>
  vi.waitFor(() => {
    const frame = document.querySelector<HTMLIFrameElement>('iframe[sandbox="allow-scripts"]') ?? assert.fail("no canvas")
    const win = frame.contentWindow ?? assert.fail("the canvas has no window")
    if (win.document.querySelector("[data-el]") === null) assert.fail("the canvas is empty")
    if (!bridged.has(win.document)) {
      bridged.add(win.document)
      bridge(win, (data) => window.dispatchEvent(new MessageEvent("message", { data, source: win })))
    }
    const pressed = document.querySelector('[aria-label="What a click does"] button[aria-pressed="true"]')?.textContent
    if (win.document.documentElement.getAttribute("data-slop-mode") !== pressed) assert.fail("the canvas has not taken the mode")
    return win
  }, wait)

const inCanvas = async (words: string) => {
  const win = await canvas()
  return [...win.document.querySelectorAll<HTMLElement>("[data-el]")].find((el) => el.textContent?.trim() === words)
}

const showsInCanvas = (words: string) => vi.waitFor(async () => assert.isDefined(await inCanvas(words), `the canvas shows ${words}`), wait)
const hidesInCanvas = (words: string) => vi.waitFor(async () => assert.isUndefined(await inCanvas(words), `the canvas still shows ${words}`), wait)

const clickInCanvas = async (words: string) => {
  const el = await vi.waitFor(async () => (await inCanvas(words)) ?? assert.fail(`no "${words}" on the canvas`), wait)
  act(() => el.click())
}

const press = (target: EventTarget, key: string, keys: KeyboardEventInit = {}) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...keys }))
  })

const popover = () => vi.waitFor(() => document.querySelector<HTMLElement>('[role="dialog"]')?.textContent ?? assert.fail("no popover"), wait)

const strip = 'nav[aria-label="Screens"] button'
const modes = '[aria-label="What a click does"] button'

const chipTexts = () => [...document.querySelectorAll('ul[aria-label="Comments to send"] li')].map((li) => li.textContent?.replace(/\s+/g, " ").trim())

it('Direct edit and delete, and the story follows (spec/web/index.md, "Story: Work on the design on its canvas"; spec/design/index.md, "Story: Edit the design by hand"; spec/design/index.md, "Story: Delete an element and its story follows"; spec/design/index.md, "Story: Undo, redo and restore")', async () => {
  const { twin, close, at } = await startShop("ana@example.com")
  await showsInCanvas("Plant shop")
  await shows("To comment on a part or change it, switch to Comment")

  await clickInCanvas("Sign up")
  await showsInCanvas("Join us")
  await click(strip, "Home")
  await showsInCanvas("Plant shop")

  await click(modes, "Comment")
  await shows("Pick any part of the design to comment on it or change it")
  await clickInCanvas("Plant shop")
  assert.include(await popover(), "Not part of a story yet")
  const editing = () => vi.waitFor(async () => (await canvas()).document.querySelector<HTMLElement>("[data-slop-editing]") ?? assert.fail("nothing is being edited"), wait)
  await click('button[role="menuitem"]', "Edit text")
  press(await editing(), "Enter")
  await vi.waitFor(async () => assert.isNull((await canvas()).document.querySelector("[data-slop-editing]")), wait)
  await click('button[role="menuitem"]', "Edit text")
  const heading = await editing()
  heading.textContent = "House plants"
  press(heading, "Enter")
  await shows('Changed "Plant shop" to "House plants"')
  await showsInCanvas("House plants")

  await clickInCanvas("Sign up")
  await vi.waitFor(async () => assert.include(await popover(), "Step 1 of 2: Open sign up"), wait)
  await click('button[role="menuitem"]', "Delete")
  await shows("Removed the Sign up button and the step 'Open sign up'")
  await hidesInCanvas("Sign up")

  await click(strip, "Sign up")
  await clickInCanvas("Join")
  await vi.waitFor(async () => assert.include(await popover(), "Step 1 of 1: Join the shop"), wait)
  await click('[role="dialog"] button', "Close")
  await click(strip, "Home")

  await click("button", "Undo: You deleted the Sign up button")
  await shows("Brought back the Sign up button")
  await showsInCanvas("Sign up")
  press(window, "z", { metaKey: true, shiftKey: true })
  await shows("Removed the Sign up button again")
  await hidesInCanvas("Sign up")
  press((await canvas()).document, "z", { ctrlKey: true })
  await shows("Brought back the Sign up button")
  await showsInCanvas("Sign up")

  await click("button", "Home, screen menu")
  await click('[role="menuitem"]', "Rename")
  await type("#screen-name", "Welcome")
  await click('button[type="submit"]', "Save")
  await shows("Renamed the Home screen to Welcome")
  await click("button", "Welcome, screen menu")
  await click('[role="menuitem"]', "Move right")
  await shows("Moved the Welcome screen")
  await vi.waitFor(() => assert.deepStrictEqual([...document.querySelectorAll('nav[aria-label="Screens"] button')].map((b) => b.textContent?.trim()), ["Sign up", "Welcome"]), wait)
  assert.deepStrictEqual(twin.tools(), ["projects_create", "design_editText", "design_deleteElement", "design_undo", "design_redo", "design_undo", "design_renameScreen", "design_moveScreen"])
  await close()

  open(twin, at)
  await showsInCanvas("Join us")
  await click(strip, "Welcome")
  await showsInCanvas("House plants")
  await hides("switch to Comment")
}, 30_000)

it('Comment on elements (spec/web/index.md, "Story: Work on the design on its canvas"; spec/design/index.md, "Story: Comment on an element")', async () => {
  const { twin, close, at } = await startShop("sam@example.com")
  await click(modes, "Comment")
  const page = (await canvas()).document
  await clickInCanvas("Sign up")
  await click('button[role="menuitem"]', "Comment")
  await type("#design-note", "Not for this part")
  await clickInCanvas("Fresh plants every week")
  await vi.waitFor(() => assert.isNull(document.querySelector("#design-note")), wait)
  await click('button[role="menuitem"]', "Comment")
  await type("#design-note", "Make it friendlier")
  await click('button[type="submit"]', "Add comment")
  await vi.waitFor(() => assert.deepStrictEqual(chipTexts(), ['1"Fresh plants every week"Make it friendlier']), wait)
  await vi.waitFor(async () => assert.strictEqual((await inCanvas("Fresh plants every week"))?.getAttribute("data-slop-marks"), "1"), wait)
  assert.strictEqual((await canvas()).document, page, "picking and commenting keep the page the canvas shows")

  await clickInCanvas("Sign up")
  await click('button[role="menuitem"]', "Comment")
  await type("#design-note", "Bigger")
  await click('button[type="submit"]', "Add comment")
  await vi.waitFor(() => assert.deepStrictEqual(chipTexts(), ['1"Fresh plants every week"Make it friendlier', "2The Sign up buttonBigger"]), wait)

  await click("button", '"Fresh plants every week": Make it friendlier')
  await type('input[id^="chip-"]', "Make it warmer")
  await click('button[type="submit"]', "Save")
  await vi.waitFor(() => assert.deepStrictEqual(chipTexts(), ['1"Fresh plants every week"Make it warmer', "2The Sign up buttonBigger"]), wait)
  assert.strictEqual(document.querySelector("#chat-input")?.getAttribute("placeholder"), "Add anything else, or just send")
  await close()

  open(twin, at)
  await vi.waitFor(() => assert.deepStrictEqual(chipTexts(), ['1"Fresh plants every week"Make it warmer', "2The Sign up buttonBigger"]), wait)
  await click(modes, "Comment")
  await clickInCanvas("Sign up")
  await click('button[role="menuitem"]', "Delete")
  await shows("Removed the Sign up button and the step 'Open sign up'")
  await vi.waitFor(() => assert.deepStrictEqual(chipTexts(), ['1"Fresh plants every week"Make it warmer', "2This part was removedBigger"]), wait)

  await click("button", 'Remove the comment on "Fresh plants every week"')
  await shows("Comment removed")
  await vi.waitFor(() => assert.deepStrictEqual(chipTexts(), ["1This part was removedBigger"]), wait)
  assert.deepStrictEqual(twin.tools(), ["projects_create", "design_comment", "design_comment", "design_rewordComment", "design_deleteElement", "design_dismissComment"])
}, 30_000)

const stepRow = (words: string) =>
  vi.waitFor(() => [...document.querySelectorAll<HTMLElement>('ol[aria-label^="Steps of"] li')].find((li) => li.textContent?.includes(words)) ?? assert.fail(`no step "${words}"`), wait)

const sideShown = () => document.querySelector('[aria-label^="Chat or"] button[aria-pressed="true"]')?.textContent?.trim()

const litInCanvas = async () => [...(await canvas()).document.querySelectorAll<HTMLElement>("[data-slop-lit]")].map((el) => el.textContent?.trim())

it('Edit a story without spending a call (spec/web/index.md, "Story: Write the stories and link them to the design"; spec/design/index.md, "Story: Write a story by hand")', async () => {
  const { twin } = await startShop("lee@example.com")
  await showsInCanvas("Plant shop")
  await click("a", "Stories")
  await shows("Join the shop")
  await click("button", "Edit Join")
  await click("button", "Add a step")
  await type('form[aria-label="Edit story"] li:last-child input', "Get a welcome email")
  await click('button[type="submit"]', "Save only")
  await shows('Edited the story "Join"')
  await shows("Design not updated yet")
  assert.include((await stepRow("Get a welcome email")).textContent, "Not in the design yet")

  await click("button", "Edit Join")
  await click("button", "Link step 3 to the design")
  await lands(/\/design$/)
  await shows("Pick the parts for step 3: Get a welcome email")
  await clickInCanvas("Plant shop")
  await vi.waitFor(async () => assert.deepStrictEqual(await litInCanvas(), ["Plant shop"]), wait)
  await click("button", "Done")
  await lands(/\/stories$/)
  await shows("The Plant shop heading")
  await click('button[type="submit"]', "Save only")
  await shows('Edited the story "Join"')
  await vi.waitFor(async () => assert.notInclude((await stepRow("Get a welcome email")).textContent, "Not in the design yet"), wait)

  const row = (await stepRow("Get a welcome email")).querySelector("button") ?? assert.fail("the step is not in the design")
  act(() => row.focus())
  await vi.waitFor(() => assert.include(document.querySelector('section[aria-label="Where the step is in the design"] iframe')?.getAttribute("srcdoc") ?? "", "data-slop-lit"), wait)
  await click('[aria-label="Chat or Stories"] button', "Chat")
  await vi.waitFor(() => assert.strictEqual(sideShown(), "Chat"), wait)
  act(() => row.click())
  await lands(/\/design$/)
  await vi.waitFor(() => assert.strictEqual(sideShown(), "Design"), wait)
  await shows("Join · step 3 of 3: Get a welcome email")
  await vi.waitFor(async () => assert.deepStrictEqual(await litInCanvas(), ["Plant shop"]), wait)
  await click(modes, "Comment")
  await clickInCanvas("Plant shop")
  await vi.waitFor(async () => assert.include(await popover(), "Step 3 of 3: Get a welcome email"), wait)
  assert.deepStrictEqual(twin.tools(), ["projects_create", "design_saveStory", "design_saveStory"])
}, 30_000)

const versions = () => [...document.querySelectorAll('ol[aria-label="Versions, newest first"] li')].map((li) => li.querySelector("span span")?.textContent?.trim())

it('Undo, redo and version history (spec/design/index.md, "Story: Undo, redo and restore"; spec/web/index.md, "Story: Write the stories and link them to the design")', async () => {
  const { twin, at } = await startShop("kim@example.com")
  await click("a", "Stories")
  await click("button", "Join, more")
  await click('[role="menuitem"]', "Delete")
  await shows('Deleted the story "Join"')
  await shows("No stories yet")

  await click("button", "Undo: You deleted the story \"Join\"")
  await shows("Join the shop")
  await click("button", "Redo: You deleted the story \"Join\"")
  await shows("No stories yet")

  const project = /^\/p\/([^/]+)\//.exec(at)?.[1] ?? assert.fail("no project in the address")
  await click("button", `${twin.projects().find((p) => p.project === project)?.name ?? ""}, project menu`)
  await click('[role="menuitem"]', "Version history")
  await lands(`/p/${project}/history`)
  await vi.waitFor(() => assert.deepStrictEqual(versions(), ['You deleted the story "Join"', "Made the shop", "Started the design"]), wait)
  await shows("Showing now")
  const older = await vi.waitFor(() => [...document.querySelectorAll<HTMLElement>('ol[aria-label="Versions, newest first"] button')].find((b) => b.textContent?.startsWith("Made the shop")) ?? assert.fail("no older version"), wait)
  act(() => older.click())
  await vi.waitFor(() => assert.include(document.querySelector('[aria-label="The version picked"]')?.textContent ?? "", "Join · 2 steps"), wait)
  await click("button", "Restore this version")
  await shows('Restored "made the shop"')
  await vi.waitFor(() => assert.deepStrictEqual(versions(), ['You restored "made the shop"', 'You deleted the story "Join"', "Made the shop", "Started the design"]), wait)

  await click("button", "Undo: You restored \"made the shop\"")
  await shows('Took back: restored "made the shop"')
  await vi.waitFor(() => assert.strictEqual(document.querySelector('ol[aria-label="Versions, newest first"] button[aria-pressed="true"]')?.textContent?.includes('You deleted the story "Join"'), true), wait)
  await click("a", "Stories")
  await shows("No stories yet")

  await click("button", "Undo: You deleted the story \"Join\"")
  await shows("Join the shop")
  await click("button", "Edit Join")
  await click("button", "Redo: You deleted the story \"Join\"")
  await shows("This story was deleted. Save keeps it as a new story.")
  await click('button[type="submit"]', "Save only")
  await shows('Added the story "Join"')
  await shows("Design not updated yet")
  assert.deepStrictEqual(twin.tools(), ["projects_create", "design_deleteStory", "design_undo", "design_redo", "design_restore", "design_undo", "design_undo", "design_redo", "design_saveStory"])
}, 30_000)
