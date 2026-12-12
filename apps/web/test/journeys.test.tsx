// spec/web/index.md, "Story: Find and manage my projects"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/web/index.md, "Story: Choose a plan and know what is left"; spec/web/index.md, "Story: Work with my teams"; spec/web/index.md, "Story: Choose what I see"; spec/billing/index.md, "Story: Choose a plan"; spec/identity/index.md, "Story: Work as a team"; spec/identity/index.md, "Story: Leave or remove someone from a team"; spec/identity/index.md, "Story: Delete my account"; spec/identity/index.md, "Story: Sign in and stay signed in"; spec/web/index.md, "Story: Work on the design on its canvas"; spec/web/index.md, "Story: Write the stories and link them to the design"; spec/design/index.md, "Story: Write a story by hand"; spec/design/index.md, "Story: Edit the design by hand"; spec/design/index.md, "Story: Delete an element and its story follows"; spec/design/index.md, "Story: Undo, redo and restore"; spec/design/index.md, "Story: Comment on an element"
// @vitest-environment happy-dom
import { assert, it } from "@effect/vitest"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, vi } from "vitest"
import { App } from "../src/App.tsx"
import type { Helper, HelperChange, Script } from "../src/dev/chatTwin.ts"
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

const bytes = () => new Uint8Array([1, 2, 3]).buffer

const makePasskey = () => Promise.resolve({ id: "pk_1", rawId: bytes(), type: "public-key", response: { clientDataJSON: bytes(), attestationObject: bytes(), getTransports: () => ["internal"] } } as unknown as Credential)

let presented = "pk_1"

const presentPasskey = () => Promise.resolve({ id: presented, rawId: bytes(), type: "public-key", response: { authenticatorData: bytes(), clientDataJSON: bytes(), signature: bytes(), userHandle: null } } as unknown as Credential)

function open(twin: ControlTwin, at: string, redirect?: (url: string) => void) {
  const heard = (error: unknown) => {
    errors.push(String(error))
  }
  const runtime = appRuntime({ fetch: twin.fetch, initialBackoffMs: 10, maxBackoffMs: 25, storage: () => window.localStorage, getAssertion: presentPasskey, makeCredential: makePasskey, ...(redirect === undefined ? {} : { redirect }) })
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
  await click("button", "Recipe cards, more")
  await click('button[role="menuitem"]', "Duplicate")
  await shows("Made Copy of Recipe cards")
  await vi.waitFor(() => assert.deepStrictEqual(cardNames(), ["Copy of Recipe cards", "Recipe cards", first.name]), wait)
  assert.deepStrictEqual(twin.tools(), ["projects_create", "projects_create", "projects_rename", "projects_rename", "projects_remove", "projects_restore", "projects_duplicate"])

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
  assert.strictEqual(twin.projects().length, 4)
}, 30_000)

async function enter(twin: ControlTwin, email: string) {
  await twin.fetch("/auth/sign-out", { method: "POST", body: "{}" })
  await twin.fetch("/auth/sign-in/magic-link", { method: "POST", body: JSON.stringify({ email }) })
  twin.openLink(email)
}

const signInByLink = async (twin: ControlTwin, email: string) => {
  await type('input[aria-label="Email"]', email)
  await click("button", "Email me a link")
  await shows("Check your email")
  return twin.openLink(email)
}

const address = () => `${window.location.pathname}${window.location.search}`

it('Choose a plan (spec/web/index.md, "Story: Choose a plan and know what is left"; spec/billing/index.md, "Story: Choose a plan"; spec/billing/prices.md, "Story: Know what a plan gives")', async () => {
  const twin = makeControlTwin()
  const left: Array<string> = []
  const signedOut = open(twin, "/pricing")
  await shows("Never uses a call")
  await shows("4 messages a call")
  await shows("25 calls each time")
  await shows("In Plan and billing, press Cancel plan and confirm.")
  await click("a", "Choose $20")
  await vi.waitFor(() => assert.strictEqual(address(), "/signin?plan=P20"), wait)
  await shows("Then you go on to pay for $20 a month on Stripe's page.")
  const chosen = await signInByLink(twin, "mara@example.com")
  assert.strictEqual(chosen, "/pricing?plan=P20")
  await signedOut()

  twin.failNextRead()
  open(twin, chosen ?? "", (url) => left.push(url))
  await shows("Your plan did not load. Check your connection and retry.")
  await click("button", "Retry")
  await shows("10 calls left")
  await shows("Your plan")
  await shows("You chose $20 a month. Pay for it on Stripe's page.")
  await click("button", "Continue to Stripe")
  await vi.waitFor(() => assert.lengthOf(left, 1), wait)
  assert.match(left[0] ?? "", /^http:\/\/slop\.localhost\/__stripe\/checkout\/cs_/)
  const back = twin.stripe(left[0] ?? "")
  assert.strictEqual(back, "/plan?checkout=done")
  act(() => navigate(back))
  await lands("/billing")
  await shows("300 calls left")
  await shows("calls left of 300")
  await click("button", "Card and receipts")
  await vi.waitFor(() => assert.lengthOf(left, 2), wait)
  await click("a", "Change plan")
  await lands("/pricing")
  await shows("Move to $100")
  await click("button", "Move to Free")
  await shows("Your projects, designs, stories and versions all stay.")
  await click('[role="dialog"] button', "Keep my plan")
  await hides("Cancel your plan?")
  act(() => navigate("/billing"))
  await click("button", "Cancel plan")
  await shows("Your projects, designs, stories and versions all stay.")
  await click('button[type="submit"]', "Cancel plan")
  await shows("Asked Stripe to end the $20 plan at the end of the month you paid for. This page shows the day once Stripe confirms.")
  await shows("Your plan ends on")
  await hides("Cancel your plan?")
  assert.isUndefined([...document.querySelectorAll("main button")].find((button) => button.textContent?.trim() === "Cancel plan"))
  await click("button", "Keep my plan")
  await vi.waitFor(() => assert.lengthOf(left, 3), wait)
  assert.deepStrictEqual(left.slice(1).map((url) => [url.startsWith("http://slop.localhost/__stripe/portal/"), twin.stripe(url)]), [[true, "/plan"], [true, "/plan"]])
  assert.deepStrictEqual(twin.tools(), ["billing_startCheckout", "billing_openPortal", "billing_cancelPlan", "billing_openPortal"])
}, 30_000)

const peopleIn = (team: string) => [...document.querySelectorAll(`ul[aria-label="People in ${team}"] li`)].map((li) => li.textContent?.replace(/\s+/g, " ").trim())

it('Make a team (spec/web/index.md, "Story: Work with my teams"; spec/identity/index.md, "Story: Work as a team"; spec/identity/index.md, "Story: Leave or remove someone from a team"; spec/identity/index.md, "Story: Delete a team")', async () => {
  const twin = makeControlTwin()
  await enter(twin, "mara@example.com")
  const mara = open(twin, "/people")
  await shows("No teams yet")
  await click("button", "New team")
  await type("#team-name", "Studio")
  await click('button[type="submit"]', "Make team")
  await shows("Made Studio. Add people by email")
  for (const email of ["ada@example.com", "bo@example.com", "cy@example.com"]) {
    await type('input[aria-label="Add someone to Studio by email"]', email)
    await click("button", "Add to Studio")
    await shows(`Invited ${email} to Studio`)
  }
  await click("button", "Cancel the invite to cy@example.com")
  await click('button[type="submit"]', "Cancel invite")
  await shows("Cancelled the invite to cy@example.com")
  await vi.waitFor(() => assert.deepStrictEqual(peopleIn("Studio"), ["Mara (you)mara@example.comOwner", "ada@example.comInvited", "bo@example.comInvited"]), wait)
  const org = twin.teams()[0]?.org ?? assert.fail("no team was made")
  await mara()

  await twin.fetch("/auth/sign-out", { method: "POST", body: "{}" })
  const invited = open(twin, `/#signin?invite=${org}&for=ada%40example.com`)
  await lands("/signin")
  assert.deepStrictEqual([window.location.search, window.location.hash], [`?invite=${org}`, "#for=ada%40example.com"])
  await shows("You are invited to a team")
  await shows("Sign in with ada@example.com, then join the team.")
  assert.strictEqual(await signInByLink(twin, "ada@example.com"), `/signin?invite=${org}`)
  await invited()
  const ada = open(twin, `/signin?invite=${org}`)
  await click("button", "Join Studio")
  await lands("/people")
  await shows("You joined Studio")
  await ada()

  await enter(twin, "bo@example.com")
  const bo = open(twin, `/signin?invite=${org}`)
  await click("button", "Join Studio")
  await shows("You joined Studio")
  await bo()

  await enter(twin, "mara@example.com")
  const again = open(twin, "/people")
  await vi.waitFor(() => assert.deepStrictEqual(peopleIn("Studio"), ["Mara (you)mara@example.comOwner", "Adaada@example.com", "Bobo@example.com"]), wait)
  assert.isNull(document.querySelector('button[aria-label="Leave Studio"]'))
  await click("button", "Bo, in Studio")
  await click('[role="menuitem"]', "Remove from team")
  await click('button[type="submit"]', "Remove")
  await shows("Removed Bo from Studio")
  await click("button", "Mara, your account")
  await click('[role="menuitem"]', "Studio")
  await vi.waitFor(() => assert.strictEqual(`${window.location.pathname}${window.location.search}`, `/projects?team=${org}`), wait)
  await shows("Nothing is shared with Studio yet")
  await again()

  await enter(twin, "dee@example.com")
  const stranger = open(twin, `/#signin?invite=${org}&for=bo%40example.com`)
  await shows("This invitation is for bo@example.com")
  await shows("You are signed in as dee@example.com. Sign out, then sign in with bo@example.com to join the team.")
  await stranger()
  await enter(twin, "cy@example.com")
  const cancelled = open(twin, `/signin?invite=${org}#for=cy%40example.com`)
  await shows("This invitation is no longer waiting")
  await cancelled()

  await enter(twin, "ada@example.com")
  const left = open(twin, "/people")
  await click("button", "Leave Studio")
  await click('button[type="submit"]', "Leave team")
  await shows("You left Studio")
  await shows("No teams yet")
  const [studio] = twin.teams()
  assert.deepStrictEqual({ name: studio?.name, owners: studio?.owners.length, members: studio?.members, invited: studio?.invited }, { name: "Studio", owners: 1, members: [], invited: [] })
  await left()

  await enter(twin, "mara@example.com")
  open(twin, "/people")
  await click("button", "Studio, team menu")
  await click('[role="menuitem"]', "Delete team")
  await click('button[type="submit"]', "Delete team")
  await shows("Deleted Studio")
  await shows("No teams yet")
  assert.strictEqual(twin.teams()[0]?.phase, "Deleted")
  await click("button", "Mara, your account")
  await find('[role="menuitem"]', "Settings")
  assert.notInclude(text(), "Show the projects of")
  act(() => navigate(`/signin?invite=${org}`))
  await shows("Studio was deleted")
  act(() => navigate(`/projects?team=${org}`))
  await shows("You are not in this team")
}, 30_000)

it('Choose what I see (spec/web/index.md, "Story: Choose what I see"; spec/web/index.md, "With Advanced mode off, no advanced detail is shown, from a menu or from an address typed by hand"; spec/identity/index.md, "Story: Delete my account")', async () => {
  const { twin, close, at } = await startShop("mara@example.com")
  const stories = at.replace(/design$/, "stories")
  await shows("A small shop that sells house")
  act(() => navigate(at.replace(/design$/, "rules")))
  await lands("/projects")
  await shows("Page not found")
  act(() => navigate(stories))
  await find("article", "Join")
  await click("button", "A small shop that sells house, project menu")
  await find('[role="menuitem"]', "Version history")
  assert.deepStrictEqual({ items: [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent?.trim()), advanced: document.querySelector("[data-advanced]") }, { items: ["Rename", "Duplicate", "Version history", "Download a copy", "Delete"], advanced: null })
  await close()

  twin.signInElsewhere("mara@example.com", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")
  twin.staffRead("mara@example.com", "openSupportView", "per_staff")
  twin.published("mara@example.com", 60)
  const saved: Array<Blob> = []
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    if (blob instanceof Blob) saved.push(blob)
    return "blob:copy"
  })
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined)
  const settings = open(twin, "/settings")
  await shows("slop.tech support looked at your account")
  await click("button", "Download")
  await vi.waitFor(() => assert.lengthOf(saved, 1), wait)
  const copy = JSON.parse(await (saved[0] ?? new Blob()).text()) as { readonly person: string; readonly projects: ReadonlyArray<{ readonly name: string; readonly design: { readonly doc: { readonly stories: ReadonlyArray<{ readonly title: string }> } } }> }
  assert.deepStrictEqual([copy.person, copy.projects.map((p) => p.design.doc.stories.map((story) => story.title))], ["mara@example.com", [["Join"]]])
  await click("button", "Add a passkey")
  await shows("Passkey added. You can sign in with it on this device")
  twin.passkey("ada@example.com", "pk_ada")
  presented = "pk_ada"
  await click("button", "Remove the passkey")
  await shows("That passkey belongs to another account, so nothing changed and this device is signed out.")
  await find("button", "Email me a link")
  presented = "pk_1"
  await settings()
  await enter(twin, "mara@example.com")
  const mine = open(twin, "/settings")
  await click("button", "Remove the passkey")
  await shows("Passkey removed")
  await find("button", "Add a passkey")
  twin.staffRead("mara@example.com", "openedRecord", "To answer your question about a build", 205)
  await shows("To answer your question about a build")
  await vi.waitFor(() => assert.lengthOf([...document.querySelectorAll('ul[aria-label="Who has opened your records"] li')].filter((li) => li.textContent?.startsWith("slop.tech support opened a record of yours,")), 205), wait)
  assert.notInclude(text(), "org_")
  await shows("Safari on iPhone")
  await click("button", "Sign out on Safari on iPhone")
  await shows("Signed out on Safari on iPhone")
  await vi.waitFor(() => assert.notInclude(document.querySelector('ul[aria-label="Devices"]')?.textContent ?? "", "Safari on iPhone"), wait)
  await click("button", "Dark")
  assert.deepStrictEqual({ dark: document.documentElement.classList.contains("dark"), kept: window.localStorage.getItem("slop.theme") }, { dark: true, kept: "Dark" })
  const advanced = await find<HTMLButtonElement>('button[role="switch"]', "")
  await vi.waitFor(() => assert.isFalse(advanced.disabled), wait)
  act(() => advanced.click())
  await shows("Advanced mode is on. Each story on Stories now shows its rules")
  await vi.waitFor(() => assert.strictEqual(advanced.getAttribute("aria-checked"), "true"), wait)
  act(() => navigate(stories))
  const rules = await find("section", "Rules of Join")
  assert.include(rules.textContent ?? "", "No rules yet. They are written when the app is created.")
  assert.isTrue(rules.hasAttribute("data-advanced"))
  act(() => navigate("/settings"))
  const off = await find<HTMLButtonElement>('button[role="switch"]', "")
  await vi.waitFor(() => assert.strictEqual(off.getAttribute("aria-checked"), "true"), wait)
  act(() => off.click())
  await shows("Advanced mode is off")
  await vi.waitFor(() => assert.strictEqual(off.getAttribute("aria-checked"), "false"), wait)
  act(() => navigate(stories))
  await find("article", "Join")
  assert.isNull(document.querySelector("[data-advanced]"))
  await mine()

  const back = open(twin, "/settings")
  await click("button", "Delete account")
  await shows("This cannot be undone.")
  await click('button[type="submit"]', "Delete my account")
  await lands("/")
  await shows("Your account is deleted")
  assert.deepStrictEqual(twin.projects(), [])
  await back()
  document.documentElement.classList.remove("dark")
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

const changed = (summary: string, design: HelperChange, parts: Partial<HelperChange> = {}): Script => ({ kind: "change", change: { ...design, summary, ...parts } })

const firstShop = (then: Helper = () => ({ kind: "fail", why: "Unreachable" })): Helper => (asked) => (asked.turn.id === 1 ? changed(shop.summary, shop) : then(asked))

const screenFor = (name: string) => ({ name, html: `<main data-el="main"><h1 data-el="title">${name}</h1></main>` })

async function startShop(email: string, helper?: Helper, redirect?: (url: string) => void) {
  const twin = makeControlTwin({ helper: firstShop(helper), buildByHand: true, staff: ["sam@slop.tech"] })
  await twin.fetch("/auth/sign-in/magic-link", { method: "POST", body: JSON.stringify({ email }) })
  twin.openLink(email)
  const close = open(twin, "/projects", redirect)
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

const sellsMore: Helper = ({ turn, design }) => turn.text === "Make it all green" ? { kind: "fail", why: "Busy" } :
  changed("Said what the shop sells", design, { screens: design.screens.map((s) => (s.name === "Home" ? { ...s, html: s.html.replace("Plant shop", "House plants, pots and seeds") } : s)) })

it('Comment on elements and send (spec/web/index.md, "Story: Send from the workspace"; spec/web/index.md, "Story: Work on the design on its canvas"; spec/design/index.md, "Story: Comment on an element"; spec/chat/index.md, "Story: Design by chatting")', async () => {
  const { twin, close, at } = await startShop("sam@example.com", sellsMore)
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

  await clickInCanvas("Plant shop")
  await click('button[role="menuitem"]', "Comment")
  await type("#design-note", "Say what we sell")
  await click('button[type="submit"]', "Add comment")
  await vi.waitFor(() => assert.deepStrictEqual(chipTexts(), ["1This part was removedBigger", "2The Plant shop headingSay what we sell"]), wait)
  await vi.waitFor(async () => assert.strictEqual((await inCanvas("Plant shop"))?.getAttribute("data-slop-marks"), "2"), wait)
  const project = /^\/p\/([^/]+)\//.exec(at)?.[1] ?? assert.fail("no project in the address")
  act(() => navigate(`/p/${project}/history`))
  const before = await vi.waitFor(() => versions().length || assert.fail("no versions yet"), wait)
  await type("#chat-input", "Make it all green")
  await click("button", "Send")
  await shows("Our helpers are busy right now. Nothing was used. Try again in a minute.")
  await vi.waitFor(() => assert.deepStrictEqual([document.querySelector<HTMLTextAreaElement>("#chat-input")?.value, chipTexts().length], ["Make it all green", 2]), wait)
  await shows("9 calls left")
  await type("#chat-input", "Keep it short")
  await click("button", "Send")
  await shows("Said what the shop sells")
  await vi.waitFor(() => assert.deepStrictEqual(chipTexts(), []), wait)
  await vi.waitFor(() => assert.strictEqual(versions().length, before + 1), wait)
  await shows("8 calls left")
  const sent = document.querySelector('ol[aria-label="Conversation"] li[aria-label="You: Keep it short"]')?.textContent ?? assert.fail("the send is not in the conversation")
  assert.include(sent, "Bigger")
  assert.include(sent, "Say what we sell")
  act(() => navigate(at))
  await showsInCanvas("House plants, pots and seeds")
  assert.isNull((await inCanvas("House plants, pots and seeds"))?.getAttribute("data-slop-marks"))
  assert.strictEqual(document.querySelector("#chat-input")?.getAttribute("placeholder"), "Say what to change")
  assert.deepStrictEqual(twin.tools(), ["projects_create", "design_comment", "design_comment", "design_rewordComment", "design_deleteElement", "design_dismissComment", "design_comment", "chat_send", "chat_send"])
}, 30_000)

const stepRow = (words: string) =>
  vi.waitFor(() => [...document.querySelectorAll<HTMLElement>('ol[aria-label^="Steps of"] li')].find((li) => li.textContent?.includes(words)) ?? assert.fail(`no step "${words}"`), wait)

const sideShown = () => document.querySelector('[aria-label^="Chat or"] button[aria-pressed="true"]')?.textContent?.trim()

const litInCanvas = async () => [...(await canvas()).document.querySelectorAll<HTMLElement>("[data-slop-lit]")].map((el) => el.textContent?.trim())

const followsTheStory: Helper = ({ turn, design, draft }) => {
  const story = design.stories.find((s) => s.id === turn.story) ?? assert.fail("no story to follow")
  const linksOf = (id: number) => story.steps.find((p) => p.id === id)?.elements ?? []
  const others = design.stories.filter((s) => s.id !== story.id)
  if (turn.cause === "StoryUpdate") return changed("Updated the design for Join", design, { stories: [...others, { ...story, behind: false }] })
  const written = draft as { readonly title: string; readonly purpose: string; readonly steps: ReadonlyArray<{ readonly id?: number; readonly text: string; readonly links: ReadonlyArray<number> }> }
  const picked = (p: (typeof written.steps)[number]) => p.id === undefined ? { text: p.text, screen: "Reviews", elements: ["review"] } : { id: p.id, text: p.text, elements: linksOf(p.id) }
  return changed("Added a Reviews screen for Join", design, {
    screens: [...design.screens, { name: "Reviews", html: '<main data-el="main"><h1 data-el="title">Reviews</h1><button data-el="review">Leave a review</button></main>' }],
    stories: [...others, { id: story.id, title: written.title, purpose: written.purpose, behind: false, steps: written.steps.map((p) => (p.links.length > 0 ? { ...(p.id === undefined ? {} : { id: p.id }), text: p.text, elements: p.links.map(String) } : picked(p))) }],
  })
}

it('Edit a story and the design follows (spec/web/index.md, "Story: Write the stories and link them to the design"; spec/web/index.md, "Story: Send from the workspace"; spec/design/index.md, "Story: Write a story by hand"; spec/chat/index.md, "Story: Design by chatting")', async () => {
  const { twin } = await startShop("lee@example.com", followsTheStory)
  await showsInCanvas("Plant shop")
  await click("a", "Stories")
  await shows("Join the shop")
  await click("button", "Edit Join")
  await click("button", "Add a step")
  await type('form[aria-label="Edit story"] li:last-child input', "Get a welcome email")
  await find('button[type="submit"]', "Save and update design · 1 call")
  await click("button", "Save only")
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
  await click("button", "Save only")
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

  await click("a", "Stories")
  await click("button", "Update design · 1 call")
  await shows("Updated the design for Join")
  await hides("Design not updated yet")
  await shows("8 calls left")
  await click("button", "Edit Join")
  await click("button", "Add a step")
  await type('form[aria-label="Edit story"] li:last-child input', "Leave a review")
  await click("button", "Add a step")
  await type('form[aria-label="Edit story"] li:last-child input', "Read the shop's name")
  await click("button", "Link step 5 to the design")
  await lands(/\/design$/)
  await shows("Pick the parts for step 5: Read the shop's name")
  await clickInCanvas("Plant shop")
  await click("button", "Done")
  await lands(/\/stories$/)
  await click('button[type="submit"]', "Save and update design · 1 call")
  await shows("Added a Reviews screen for Join")
  await vi.waitFor(() => assert.isNull(document.querySelector('form[aria-label="Edit story"]')), wait)
  assert.include((await stepRow("Leave a review")).textContent, "Reviews")
  assert.include((await stepRow("Read the shop's name")).textContent, "Home")
  assert.notInclude(text(), "Design not updated yet")
  await shows("7 calls left")
  assert.deepStrictEqual(twin.tools(), ["projects_create", "design_saveStory", "design_saveStory", "chat_send", "chat_send"])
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
  await click("button", "Save only")
  await shows('Added the story "Join"')
  await shows("Design not updated yet")
  assert.deepStrictEqual(twin.tools(), ["projects_create", "design_deleteStory", "design_undo", "design_redo", "design_restore", "design_undo", "design_undo", "design_redo", "design_saveStory"])
}, 30_000)

it('First design from the home prompt (spec/web/index.md, "Story: Send from the workspace"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/chat/index.md, "Story: Design by chatting")', async () => {
  const twin = makeControlTwin({ helper: firstShop() })
  const prompt = "A small shop that sells house plants"
  const signedOut = open(twin, "/")
  await type('textarea[aria-label="What do you want to make?"]', prompt)
  await click("button", "Start")
  await lands("/signin")
  await signInByLink(twin, "ivy@example.com")
  await signedOut()

  open(twin, "/projects")
  await lands(/^\/p\/prj_[0-9A-Z]{26}\/design$/)
  await showsInCanvas("Plant shop")
  await shows("made the shop")
  await shows("9 calls left")
  assert.isNotNull(document.querySelector(`ol[aria-label="Conversation"] li[aria-label="You: ${prompt}"]`))
  await click(strip, "Sign up")
  await showsInCanvas("Join us")
  await click("a", "Stories")
  await find("article", "Join")
  await shows("Join the shop")
  assert.deepStrictEqual(twin.tools(), ["projects_create"])
}, 30_000)

it('Run out of free calls and choose a plan (spec/web/index.md, "Story: Send from the workspace"; spec/web/index.md, "Story: Choose a plan and know what is left"; spec/billing/index.md, "Story: Use calls"; spec/billing/index.md, "Story: Choose a plan")', async () => {
  const left: Array<string> = []
  const { twin, at } = await startShop("noor@example.com", ({ turn, design }) => changed(`Added the ${turn.text} screen`, design, { screens: [...design.screens, screenFor(turn.text)] }), (url) => left.push(url))
  await showsInCanvas("Plant shop")
  await shows("9 calls left")
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    await type("#chat-input", `Page ${n}`)
    await click("button", "Send")
    await shows(`Added the Page ${n} screen`)
  }
  await shows("You have used your 10 free calls this month")
  await shows("Everything you made stays open and shareable, and editing text is still free.")
  await shows("0 calls left")
  assert.isUndefined([...document.querySelectorAll("button")].find((button) => button.textContent?.trim().startsWith("Send")))

  await click("a", "See plans")
  await lands("/pricing")
  await click("button", "Choose $20")
  await vi.waitFor(() => assert.lengthOf(left, 1), wait)
  act(() => navigate(twin.stripe(left[0] ?? "")))
  await lands("/billing")
  await shows("300 calls left")

  act(() => navigate(at))
  await click("button", "Medium")
  const sizes = await vi.waitFor(() => [...document.querySelectorAll('[role="menuitemradio"]')].map((item) => [item.textContent?.match(/^(Tiny|Small|Medium|Large)/)?.[0], item.hasAttribute("data-disabled")]), wait)
  assert.deepStrictEqual(sizes, [["Tiny", false], ["Small", false], ["Medium", false], ["Large", false]])
  const large = await vi.waitFor(() => [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].find((item) => item.textContent?.startsWith("Large")) ?? assert.fail("no Large size"), wait)
  act(() => large.click())
  await type("#chat-input", "Checkout")
  await click("button", "Send · 3 calls")
  await shows("Added the Checkout screen")
  await shows("297 calls left")
  assert.deepStrictEqual(twin.tools().filter((tool) => !tool.startsWith("chat_")), ["projects_create", "billing_startCheckout"])
}, 30_000)

const choose = async (selector: string, value: string) => {
  const el = await vi.waitFor(() => document.querySelector<HTMLSelectElement>(selector) ?? assert.fail(`no choice ${selector}`), wait)
  act(() => {
    Reflect.set(HTMLSelectElement.prototype, "value", value, el)
    el.dispatchEvent(new Event("change", { bubbles: true }))
  })
}

const sharedLink = () => vi.waitFor(() => /\/s\/org_[0-9A-Z]{26}\/prj_[0-9A-Z]{26}\/link_[0-9A-Z]{26}/.exec(document.querySelector('[role="dialog"]')?.textContent ?? "")?.[0] ?? assert.fail("no link to copy"), wait)

const yourComments = () => [...document.querySelectorAll('section[aria-labelledby="your-comments"] li')].map((li) => li.textContent?.replace(/\s+/g, " ").trim())

const friendlier: Helper = ({ design }) => changed("Made it friendlier", design, { screens: design.screens.map((s) => (s.name === "Home" ? { ...s, html: s.html.replace("Fresh plants every week", "Hello, plant lover") } : s)) })

it('Share the design with a stakeholder who comments (spec/web/index.md, "Story: Share a project and open what is shared"; spec/review/index.md, "Story: Share the design"; spec/design/index.md, "Story: Comment on an element"; spec/web/index.md, "Story: Send from the workspace")', async () => {
  const { twin, close, at } = await startShop("mara@example.com", friendlier)
  await showsInCanvas("Fresh plants every week")
  await click("a", "Share")
  await vi.waitFor(() => assert.strictEqual(address(), `${at}?dialog=share`), wait)
  await shows("Who can open it")
  await choose("#share-Design-who", "Anyone")
  const link = await sharedLink()
  await click("button", "Close")
  await vi.waitFor(() => assert.strictEqual(address(), at), wait)
  await close()

  await twin.fetch("/auth/sign-out", { method: "POST", body: "{}" })
  const visit = open(twin, link)
  await shows("A small shop that sells house")
  await shows("Open sign up")
  assert.isNull(document.querySelector("#chat-input"))
  await click(modes, "Comment")
  await clickInCanvas("Fresh plants every week")
  await type("#visitor-name", "Sam")
  await click("button", "Continue")
  await type("#design-note", "Make it friendlier")
  await click('button[type="submit"]', "Add comment")
  await vi.waitFor(() => assert.deepStrictEqual(yourComments(), ['Make it friendlier"Fresh plants every week" · Sent to the owner']), wait)
  await click("button", "Report this page")
  await type("#report-why", "It copies another shop")
  await click('button[type="submit"]', "Send report")
  await shows("Thank you. slop.tech will look at it.")
  await visit()

  await enter(twin, "mara@example.com")
  open(twin, at)
  await vi.waitFor(() => assert.deepStrictEqual(chipTexts().length, 1), wait)
  await find("button", '"Fresh plants every week": Make it friendlier, from Sam')
  await click("button", "Send")
  await shows("Made it friendlier")
  await vi.waitFor(() => assert.deepStrictEqual(chipTexts(), []), wait)
  await showsInCanvas("Hello, plant lover")
  await cleanups.splice(0).reverse().reduce((done, cleanup) => done.then(cleanup), Promise.resolve())

  await twin.fetch("/auth/sign-out", { method: "POST", body: "{}" })
  open(twin, link)
  await vi.waitFor(() => assert.deepStrictEqual(yourComments(), ['Make it friendlier"Hello, plant lover" · Done']), wait)
  assert.deepStrictEqual(twin.tools().filter((tool) => tool.startsWith("review_")), ["review_choose"])
}, 30_000)

it('Work with a team (spec/web/index.md, "Story: Share a project and open what is shared"; spec/review/index.md, "Story: Share the design"; spec/web/index.md, "Story: Work with my teams"; spec/identity/index.md, "Story: Work as a team")', async () => {
  const { twin, close, at } = await startShop("mara@example.com")
  await close()
  open(twin, "/people")
  await click("button", "New team")
  await type("#team-name", "Studio")
  await click('button[type="submit"]', "Make team")
  await type('input[aria-label="Add someone to Studio by email"]', "ada@example.com")
  await click("button", "Add to Studio")
  await shows("Invited ada@example.com to Studio")
  const org = twin.teams()[0]?.org ?? assert.fail("no team was made")
  await cleanups.splice(0).reverse().reduce((done, cleanup) => done.then(cleanup), Promise.resolve())

  await enter(twin, "ada@example.com")
  const joining = open(twin, `/signin?invite=${org}`)
  await click("button", "Join Studio")
  await shows("You joined Studio")
  await joining()

  await enter(twin, "mara@example.com")
  const sharing = open(twin, `${at}?dialog=share`)
  await click("button", "Add Studio")
  await shows("Studio can view the design")
  await type("#share-Design-email", "bo@example.com")
  await choose("#share-Design-can", "CanEdit")
  await click('button[type="submit"]', "Invite")
  await shows("bo@example.com can edit the design")
  const who = () => [...document.querySelectorAll('ul[aria-label="Who can open the design"] li')].map((li) => li.textContent?.replace(/\s+/g, " ").trim())
  await vi.waitFor(() => assert.deepStrictEqual(who(), ["MaraOwner", "bo@example.comCan edit, views and comments until they choose a planRemove", "StudioCan viewRemove"]), wait)
  await sharing()

  await enter(twin, "ada@example.com")
  const ada = open(twin, "/projects/shared")
  await shows("Mara · Can view")
  assert.isNull(document.querySelector('button[aria-label$=", more"]'))
  await click("a", "A small shop that sells house")
  await lands(at)
  await shows("You can view this design and comment on it.")
  assert.isNull(document.querySelector("#chat-input"))
  await vi.waitFor(() => assert.deepStrictEqual([...document.querySelectorAll('ul[aria-label="Here now"] li')].map((li) => li.getAttribute("title")), ["Ada"]), wait)
  assert.notInclude(text(), "Share")
  await ada()

  await enter(twin, "bo@example.com")
  open(twin, "/projects/shared")
  await shows("Mara · Can view")
  await click("a", "A small shop that sells house")
  await lands(at)
  await shows("You can view and comment. With a paid plan you can edit this project and use its chat.")
  assert.isNull(document.querySelector("#chat-input"))
}, 30_000)

const stagesSeen = () => [...document.querySelectorAll('ol[aria-label="Stages"] li')].map((li) => li.getAttribute("data-state"))
const linesSeen = () => [...document.querySelectorAll('ul[aria-label="What the helpers are doing"] li')].map((li) => [...li.querySelectorAll("span")].filter((s) => s.children.length === 0 && s.textContent !== "").map((s) => s.textContent).join(" "))
const topBar = (label: string) => find("header button, header a", label)

async function choosePlan(twin: ControlTwin, left: ReadonlyArray<string>) {
  act(() => navigate("/pricing"))
  await click("button", "Choose $20")
  await vi.waitFor(() => assert.lengthOf(left, 1), wait)
  act(() => navigate(twin.stripe(left[0] ?? "")))
  await shows("300 calls left")
}

async function advanced(on: boolean) {
  act(() => navigate("/settings"))
  const flip = await find<HTMLButtonElement>('button[role="switch"]', "")
  await vi.waitFor(() => assert.isFalse(flip.disabled), wait)
  if ((flip.getAttribute("aria-checked") === "true") !== on) act(() => flip.click())
  await vi.waitFor(() => assert.strictEqual(flip.getAttribute("aria-checked"), String(on)), wait)
}

it(`Create the app, follow its build, publish it and go back (spec/web/index.md, "Story: Create the app, follow its build and publish it"; spec/builds/index.md, "Story: Create the app"; spec/builds/index.md, "Story: Stop a build"; spec/hosting/index.md, "Story: Publish and go back"; spec/hosting/names.md, "Story: Name my app"; spec/web/index.md, "With Advanced mode on, each story shows the rules its app's build wrote for it, each with its state and, on request, its formal model, and before any are written says so")`, async () => {
  const left: Array<string> = []
  const { twin, close, at } = await startShop("ines@example.com", ({ turn, design }) => changed(turn.text, design, { screens: design.screens.map((s) => (s.name === "Home" ? { ...s, html: s.html.replace(/Fresh plants every week|Hello, plant lover/, turn.text) } : s)) }), (url) => left.push(url))
  const project = at.split("/")[2] ?? ""
  const app = at.replace(/design$/, "app")
  await showsInCanvas("Plant shop")
  await topBar("See plans")
  act(() => navigate(app))
  await shows("App builds come with the paid plans.")

  await choosePlan(twin, left)
  act(() => navigate(app))
  await shows("Make it a real app")
  await shows("in about 2 minutes")
  await click("section button", "Create app · 25 calls")
  await type("#app-name", "paypa1")
  await click('[role="dialog"] button[type="submit"]', "Create app · 25 calls")
  await shows("That address looks like a well-known brand's.")
  await click('[role="dialog"] button', "Use my-app")
  await click('[role="dialog"] button[type="submit"]', "Create app · 25 calls")
  await shows("Creating your app")
  await click("button", "Stop")
  await click('[role="dialog"] button', "Stop")
  await shows("Make it a real app")
  await click("section button", "Create app · 25 calls")
  await shows("my-app.slop.tech is already this app's. Another address lets that one go.")
  await type("#app-name", "my-shop")
  await click('[role="dialog"] button[type="submit"]', "Create app · 25 calls")
  await shows("Creating your app")
  assert.deepStrictEqual([stagesSeen(), linesSeen()], [["StageWorking", "StageWaiting", "StageWaiting", "StageWaiting"], ["Planning “Join” Working"]])

  for (const beat of [1, 2, 3]) assert.isTrue(twin.advanceBuild(project), `beat ${beat}`)
  await shows("Fixing a problem")
  const seen = [stagesSeen(), linesSeen()]
  assert.deepStrictEqual(seen, [["StageDone", "StageWorking", "StageWaiting", "StageWaiting"], ["Tidying up “Join”. Nothing for you to do. Fixing a problem"]])
  await close()
  const reopened = open(twin, app)
  await shows("Fixing a problem")
  assert.deepStrictEqual([stagesSeen(), linesSeen()], seen)
  await shows("About 2 minutes left")
  act(() => navigate(at))
  await topBar("Building…")
  act(() => navigate(app))

  for (const beat of [4, 5]) assert.isTrue(twin.advanceBuild(project), `beat ${beat}`)
  await shows("Almost done")
  assert.isUndefined([...document.querySelectorAll("main button")].find((b) => b.textContent?.trim() === "Stop"))
  assert.isTrue(twin.advanceBuild(project), "beat 6")
  await shows("Your preview is ready.")
  await shows("my-shop--preview.slop.tech")
  await shows("Not published yet")
  act(() => navigate("/projects"))
  await shows("Preview ready")
  act(() => navigate(at))
  await click("header button", "Publish")
  await shows("Published")
  await topBar("Open app")
  await advanced(true)
  act(() => navigate(at.replace(/design$/, "stories")))
  const rules = await find("section", "Rules of Join")
  assert.include(rules.textContent ?? "", "Each step of \"Join\" works as it is written")
  assert.include(rules.textContent ?? "", "proved")
  await click("button", "Formal model")
  await shows("pure def lawStory")
  act(() => navigate(app))
  await click("button", "Technical detail")
  await shows("call-2, recorded")
  await shows("Version 1 of the design")

  act(() => navigate(at))
  await type("#chat-input", "Hello, plant lover")
  await click("button", "Send")
  await showsInCanvas("Hello, plant lover")
  await click("header button", "Update app")
  await shows("Since the app was built:")
  await shows("Hello, plant lover")
  await click('[role="dialog"] button', "Update app · 5 calls")
  await lands(app)
  await shows("Updating your app")
  for (const beat of [1, 2, 3, 4, 5, 6]) assert.isTrue(twin.advanceBuild(project), `update beat ${beat}`)
  await shows("Version 2")
  await shows("The preview is newer.")
  await click('ol[aria-label="Your app"] button', "Publish")
  await shows("Going back changes the app, not what its users have saved.")
  await click("button", "Go back to the previous version")
  await shows("Back to version 1")
  await hides("Go back to the previous version")
  await click('ol[aria-label="Your app"] button', "Stop publishing")
  await shows("Not published")
  await find('ol[aria-label="Your app"] button', "Publish")
  await click('ol[aria-label="Your app"] button', "Publish version 1 again")
  await shows("Published again")
  await hides("Not published")

  act(() => navigate(at))
  await topBar("Publish")
  assert.isTrue(twin.takeDown(project, "ThePreview", "It asks for card numbers."))
  await topBar("Open app")
  act(() => navigate(app))
  await shows("It opens for nobody, you included, until our team puts it back.")
  await shows("It asks for card numbers.")
  await hides("It asks for card numbers..")
  assert.isUndefined([...document.querySelectorAll('ol[aria-label="Your app"] button')].find((b) => b.textContent?.startsWith("Publish")))
  act(() => navigate("/projects"))
  await shows("Taken down")
  assert.isTrue(twin.reinstate(project, "ThePreview"))
  act(() => navigate(app))
  await find('ol[aria-label="Your app"] button', "Publish")
  act(() => navigate(at))
  await topBar("Publish")
  await type("#chat-input", "Plants for shady rooms")
  await click("button", "Send")
  await showsInCanvas("Plants for shady rooms")
  await click("header button", "Update app")
  await click('[role="dialog"] button', "Update app · 5 calls")
  await shows("Updating your app")
  await click("button", "Stop")
  await click('[role="dialog"] button', "Stop")
  await shows("Stopped. No calls were used.")
  await click("main button", "Update app · 5 calls")
  await click('[role="dialog"] button', "Update app · 5 calls")
  await shows("Updating your app")
  assert.isTrue(twin.failBuild(project))
  await shows("Something went wrong.")
  await shows("No calls were used, and your preview and published app are as they were.")
  act(() => navigate(`${at}?dialog=share`))
  await type("#share-Design-email", "vi@example.com")
  await click('button[type="submit"]', "Invite")
  await shows("vi@example.com can view the design")
  await reopened()
  await enter(twin, "vi@example.com")
  const viewing = open(twin, app)
  await shows("Something went wrong.")
  assert.deepStrictEqual([...document.querySelectorAll('section[role="alert"] button')].map((b) => b.textContent), [])
  await viewing()
  await enter(twin, "ines@example.com")
  const back = open(twin, app)
  await shows("Something went wrong.")
  await click("button", "Close")
  await hides("Something went wrong.")
  act(() => navigate(at.replace(/design$/, "stories")))
  await shows("Each step of \"Join\" works as it is written")
  await hides("The last build wrote no rules for this story.")
  await hides("They are written when the app is created.")
  act(() => navigate(app))

  await click("button", "Change the app's address")
  await shows("my-shop.slop.tech and my-shop--preview.slop.tech will stop working.")
  await type("#app-name", "plant-shop")
  await click('[role="dialog"] button[type="submit"]', "Change address")
  await shows("plant-shop--preview.slop.tech")

  assert.isTrue(twin.takeDown(project, "ThePublished", "It copies another shop"))
  await shows("It copies another shop")
  await hides("Go back to the previous version")
  assert.isNull(document.querySelector('a[aria-label="Open the published app"]'))
  assert.isTrue(twin.takeDown(project, "ThePreview", "It asks for card numbers"))
  await shows("It asks for card numbers")
  await shows("It opens for nobody, you included, until our team puts it back.")
  assert.isNull(document.querySelector('a[aria-label="Open the preview"], a[aria-label="Share the preview"]'))
  act(() => navigate(at))
  await topBar("Update app")
  assert.isNull(document.querySelector("header a[href^='https://']"))
  act(() => navigate("/projects"))
  await shows("Taken down")
  act(() => navigate(app))

  await advanced(false)
  for (const tab of [app, at.replace(/design$/, "stories")]) {
    act(() => navigate(tab))
    await shows(tab === app ? "plant-shop.slop.tech" : "Join the shop")
    assert.isNull(document.querySelector("[data-advanced]"))
  }
  await back()
}, 60_000)

const standing = () => vi.waitFor(() => document.querySelector('section[aria-label="Where the domain stands"]')?.textContent ?? assert.fail("no domain standing"), wait)
const standsAt = (words: string) => vi.waitFor(async () => assert.include(await standing(), words), wait)

it(`Connect or buy a domain (spec/web/index.md, "Story: Give the app a domain"; spec/web/index.md, "Only the project's owner is offered a way to connect or buy a domain, only on a paid plan, only once the app exists, and only while the app holds none"; spec/hosting/domains.md, "Story: Use a domain I own"; spec/hosting/domains.md, "Story: Buy a domain"; spec/billing/index.md, "Story: Pay for a domain")`, async () => {
  const left: Array<string> = []
  const { twin, close, at } = await startShop("dana@example.com", undefined, (url) => left.push(url))
  const project = at.split("/")[2] ?? ""
  const app = at.replace(/design$/, "app")
  const domain = `${app}/domain`
  await showsInCanvas("Plant shop")
  act(() => navigate(domain))
  await shows("A domain comes with the paid plans")
  assert.isNull(document.querySelector("#own-domain"))
  await choosePlan(twin, left)
  act(() => navigate(domain))
  await shows("Create the app first")
  assert.isNull(document.querySelector("#own-domain"))
  await click("a", "Go to App")
  await lands(app)
  await click("section button", "Create app · 25 calls")
  await type("#app-name", "dana-plants")
  await click('[role="dialog"] button[type="submit"]', "Create app · 25 calls")
  await shows("Creating your app")
  await vi.waitFor(() => {
    twin.advanceBuild(project)
    assert.include(text(), "Your preview is ready.")
  }, wait)
  await shows("An address of your own, like myshop.com")
  await click("a", "Add a domain")
  await lands(domain)
  await standsAt("No domain yet")
  await type("#own-domain", "not a domain")
  await click('button[type="submit"]', "Connect")
  await vi.waitFor(() => assert.notStrictEqual(document.querySelector("#own-domain-wrong")?.textContent ?? "", ""), wait)
  await type("#own-domain", "dana-plants.com")
  await click('button[type="submit"]', "Connect")
  await standsAt("The app opens at www.dana-plants.com.")
  await standsAt("Setting up")
  await shows("Name, or Host")
  await shows("Value, or Points to")
  await shows("origin.slop.tech")
  await shows("look for Forwarding or Redirect")
  assert.notInclude(text(), "DNS settings")
  await click("button", "Where do I add it?")
  await shows("GoDaddy:")
  await shows("Somewhere else:")
  assert.isTrue(twin.domainSeen(project))
  await standsAt("Active")
  act(() => navigate(app))
  await click("a", "Manage")
  await lands(domain)
  await click("button", "Stop using this domain")
  await shows("Your app stays at its slop.tech address.")
  await click('[role="dialog"] button', "Stop using it")
  await standsAt("No domain yet")

  await type("#find-domain", "danaplants")
  await click('button[type="submit"]', "Search")
  await click("button", "Buy danaplants.com for $12 a year")
  await vi.waitFor(() => assert.lengthOf(left, 2), wait)
  act(() => navigate(twin.stripe(left[1] ?? "")))
  await lands(domain)
  await standsAt("The app opens at www.danaplants.com.")
  await standsAt("Setting up")
  await shows("Bought. It sets itself up, with nothing for you to add.")
  assert.notInclude(text(), "Name, or Host")
  assert.isTrue(twin.domainSeen(project))
  await standsAt("Active")
  await shows("Renew every year · $12 a year")
  await shows("A reminder comes 30 days and 7 days before.")
  const renews = await find<HTMLButtonElement>('button[role="switch"]', "")
  assert.strictEqual(renews.getAttribute("aria-checked"), "true")
  act(() => renews.click())
  await shows("It will not renew")
  await vi.waitFor(() => assert.strictEqual(document.querySelector('button[role="switch"]')?.getAttribute("aria-checked"), "false"), wait)
  await click("button", "Move it to another company")
  await shows("give them this transfer code")
  act(() => navigate(app))
  await click("a", "Manage")
  await lands(domain)
  await close()
}, 40_000)

it(`Answer a support question as staff (spec/web/index.md, "Story: Look after slop.tech as staff"; spec/identity/index.md, "Story: Answer a support question"; spec/identity/index.md, "Story: Suspend an account"; spec/models/index.md, "Story: Read a call's record"; spec/billing/index.md, "Story: Watch each person's margin"; spec/hosting/names.md, "Story: Name my app"; spec/web/index.md, "Every signed-in page of a paused account says it is paused and why")`, async () => {
  const left: Array<string> = []
  const { twin, close, at } = await startShop("dana@example.com", undefined, (url) => left.push(url))
  const project = at.split("/")[2] ?? ""
  const app = at.replace(/design$/, "app")
  await showsInCanvas("Plant shop")
  await choosePlan(twin, left)
  act(() => navigate(app))
  await click("section button", "Create app · 25 calls")
  await type("#app-name", "leaf-shop")
  await click('[role="dialog"] button[type="submit"]', "Create app · 25 calls")
  await shows("Creating your app")
  assert.isTrue(twin.advanceBuild(project))
  assert.isTrue(twin.failBuild(project))
  await shows("Something went wrong.")
  for (const page of [app, at, "/projects", "/settings", "/billing", "/help"]) {
    act(() => navigate(page))
    await vi.waitFor(() => assert.strictEqual(window.location.pathname, page), wait)
    assert.isNull(document.querySelector('a[href^="/staff"]'), page)
  }
  act(() => navigate("/staff"))
  await shows("This page is for slop.tech staff")
  await close()

  await enter(twin, "sam@slop.tech")
  const staff = open(twin, "/staff/builds")
  await shows("The app did not build")
  await click("a", "build-1")
  await lands("/staff/record")
  await shows("Why are you opening this?")
  const opens = await find<HTMLButtonElement>("button", "Open the records")
  assert.isTrue(opens.disabled)
  await type("#staff-reason", "   ")
  assert.isTrue((await find<HTMLButtonElement>("button", "Open the records")).disabled)
  await type("#staff-reason", "Dana asked why her build failed")
  await click("button", "Open the records")
  await click("button", "Open call-1")
  await shows("Plan the build")
  await click("a", "The project")
  await lands("/staff/project")
  await type("#staff-reason", "Dana asked why her build failed")
  await click("button", "Open the project")
  await shows("Build 1: something went wrong.")
  await find("a", "build-1")
  await shows("Nothing up")
  const owner = await vi.waitFor(() => document.querySelector<HTMLAnchorElement>('dd a[href^="/staff/person"]') ?? assert.fail("no owner link"), wait)
  assert.include(owner.href, "opening=")
  await click("a", "Find")
  await type("#staff-find", "dana@example.com")
  await click('button[type="submit"]', "Find")
  await lands("/staff/person")
  await type("#staff-reason", "Dana asked about her plan")
  await click("button", "Open their account")
  await shows("dana@example.com")
  await shows("$20 plan.")
  await vi.waitFor(() => assert.lengthOf(document.querySelectorAll('ul[aria-label="Their projects"] a[href^="/staff/project"]'), 1), wait)
  await vi.waitFor(() => assert.include(document.querySelector('table[aria-label="Their builds"]')?.textContent ?? "", "Something went wrong"), wait)
  const person = `${window.location.pathname}${window.location.search}`
  await click("button", "Suspend account")
  const suspends = await find<HTMLButtonElement>('[role="dialog"] button[type="submit"]', "Suspend account")
  assert.isTrue(suspends.disabled)
  await type("#suspend-why", "it sends spam")
  await click('[role="dialog"] button[type="submit"]', "Suspend account")
  await shows("Paused: it sends spam")

  await click("a", "Cost")
  await lands("/staff/cost")
  await vi.waitFor(() => assert.include(document.querySelector('table[aria-label="By plan"]')?.textContent ?? "", "$20 plan"), wait)
  await vi.waitFor(() => assert.include([...document.querySelectorAll<HTMLAnchorElement>('table[aria-label="Paid against cost"] a[href^="/staff/person"]')].map((a) => a.textContent).join(" "), "Dana"), wait)
  await shows("what hosting costs is not recorded yet")

  await click("a", "Reserved names")
  await type("#staff-name", "leaf-shop")
  await shows("An app has that name.")
  await type("#staff-name", "slop-shop")
  await click('button[type="submit"]', "Reserve")
  await vi.waitFor(() => assert.include(document.querySelector('ul[aria-label="Reserved names"]')?.textContent ?? "", "slop-shop"), wait)
  await click("button", "Free the name slop-shop")
  await shows("No names are reserved.")
  await staff()

  await enter(twin, "dana@example.com")
  const dana = open(twin, "/projects")
  await shows("Your account is paused: it sends spam")
  act(() => navigate("/settings"))
  await shows("Your account is paused: it sends spam")
  await shows("slop.tech support opened a record of yours")
  await shows("slop.tech support looked at one of your projects")
  await shows("slop.tech support looked at your account")
  await shows("Dana asked about her plan")
  assert.notInclude(text(), "org_")
  assert.lengthOf([...document.querySelectorAll("li")].filter((li) => li.textContent?.startsWith("slop.tech support opened a record of yours")), 1)
  await dana()

  await enter(twin, "sam@slop.tech")
  const again = open(twin, person)
  await click("button", "Reinstate")
  await find("button", "Suspend account")
  await again()

  await enter(twin, "dana@example.com")
  open(twin, "/projects")
  await shows("New project")
  await hides("Your account is paused")
}, 60_000)
