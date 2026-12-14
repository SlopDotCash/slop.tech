// spec/web/index.md, "Story: Find and manage my projects"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/web/index.md, "Story: Choose a plan and know what is left"; spec/web/index.md, "Story: Work with my teams"; spec/web/index.md, "Story: Choose what I see"; spec/billing/index.md, "Story: Choose a plan"; spec/identity/index.md, "Story: Work as a team"; spec/identity/index.md, "Story: Leave or remove someone from a team"; spec/identity/index.md, "Story: Delete my account"; spec/identity/index.md, "Story: Sign in and stay signed in"; spec/web/index.md, "Story: Work on the design on its canvas"; spec/web/index.md, "Story: Write the stories and link them to the design"; spec/design/index.md, "Story: Write a story by hand"; spec/design/index.md, "Story: Edit the design by hand"; spec/design/index.md, "Story: Delete an element and its story follows"; spec/design/index.md, "Story: Undo, redo and restore"; spec/design/index.md, "Story: Comment on an element"
// @vitest-environment happy-dom
import { assert, it } from "@effect/vitest"
import { strFromU8, unzipSync } from "fflate"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, vi } from "vitest"
import { PuzzleGiven, ids, solvePuzzle } from "@vc/kit"
import { Schema } from "effect"
import { App } from "../src/App.tsx"
import type { Helper, HelperChange, Script } from "../src/dev/chatTwin.ts"
import { type ControlTwin, makeControlTwin } from "../src/dev/control.ts"
import { installTurnstileTwin, turnstileTestKeys } from "../src/dev/turnstileTwin.ts"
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
  window.sessionStorage.clear()
  assert.deepStrictEqual(errors, [])
})

const downloads = (names?: Array<string>) => {
  const saved: Array<Blob> = []
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    if (blob instanceof Blob) saved.push(blob)
    return "blob:copy"
  })
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    if (this.download) names?.push(this.download)
    else HTMLElement.prototype.click.call(this)
  })
  return saved
}

const wait = { timeout: 4000 }

const bytes = () => new Uint8Array([1, 2, 3]).buffer

let made = 0
const makePasskey = () => {
  made += 1
  return Promise.resolve({ id: `pk_${made}`, rawId: bytes(), type: "public-key", response: { clientDataJSON: bytes(), attestationObject: bytes(), getTransports: () => ["internal"] } } as unknown as Credential)
}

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

async function unzipped(zip: Blob): Promise<ReadonlyArray<readonly [string, string]>> {
  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()))
  return Object.entries(files).map(([path, bytes]) => [path, strFromU8(bytes)] as const)
}
const shows = (words: string) => vi.waitFor(() => assert.include(text(), words), wait)
const hides = (words: string) => vi.waitFor(() => assert.notInclude(text(), words), wait)
const lands = (path: RegExp | string) => vi.waitFor(() => (typeof path === "string" ? assert.strictEqual(window.location.pathname, path) : assert.match(window.location.pathname, path)), wait)

const pick = <E extends HTMLElement>(selector: string, label: string) =>
  [...document.querySelectorAll<E>(selector)].find((el) => el.getAttribute("aria-label") === label || el.textContent?.trim() === label) ?? assert.fail(`no ${selector} "${label}"`)

const find = <E extends HTMLElement>(selector: string, label: string) => vi.waitFor(() => pick<E>(selector, label), wait)

const click = async (selector: string, label: string) => {
  const el = await vi.waitFor(() => {
    const found = pick(selector, label)
    return found.matches(":disabled, [aria-disabled='true']") ? assert.fail(`${selector} "${label}" is disabled`) : found
  }, wait)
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

it('Keep my projects in order (spec/web/index.md, "Story: Find and manage my projects"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/identity/index.md, "Story: Sign in and stay signed in")', async () => {
  const unwidgeted = installTurnstileTwin(window)
  cleanups.push(() => Promise.resolve(unwidgeted()))
  const blocked = open(makeControlTwin({ turnstile: turnstileTestKeys.block }), "/signin")
  await shows("The check that you are a person did not work, so no link can be sent.")
  assert.isTrue(pick("button", "Email me a link").matches(":disabled"))
  await blocked()

  const twin = makeControlTwin({ turnstile: turnstileTestKeys.pass })
  const prompt = "A booking page for my yoga studio with class passes"

  const signedOut = open(twin, "/")
  await shows("What do you want to make?")
  await type('textarea[aria-label="What do you want to make?"]', prompt)
  await click("button", "Start")
  await lands("/signin")
  await shows(prompt)
  await shows("Success!")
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
  assert.deepStrictEqual([...document.querySelectorAll('[role="region"][aria-label="Notifications"] > *')].map((note) => note.textContent?.includes("Made Copy of Recipe cards")), [true])
  await vi.waitFor(() => assert.deepStrictEqual(cardNames(), ["Copy of Recipe cards", "Recipe cards", first.name]), wait)
  assert.deepStrictEqual(twin.tools(), ["projects_create", "projects_create", "projects_rename", "projects_rename", "projects_remove", "projects_restore", "projects_duplicate"])

  twin.failNextList(503)
  act(() => navigate(`/p/${first.project}/design`))
  await shows("Your projects did not load. Check your connection and retry.")
  await click("button", "Retry")
  await shows(emptyDesign)
  await signedIn()

  let down = true
  const flaky: ControlTwin = { ...twin, fetch: (input, init) => (down && typeof input === "string" && input.endsWith("/auth/get-session") ? Promise.reject(new TypeError("Failed to fetch")) : twin.fetch(input, init)) }
  const offline = open(flaky, "/projects")
  await shows("slop.tech did not load. Check your connection and retry.")
  assert.notInclude(text(), "Email me a link")
  down = false
  await click("button", "Retry")
  await shows(first.name)
  await offline()

  window.localStorage.setItem("slop.web", JSON.stringify({ kept: prompt, making: "prj_00000000000000000000000001" }))
  open(twin, "/")
  await type('textarea[aria-label="What do you want to make?"]', "A recipe swap for my book club")
  await click("button", "Start")
  await shows("Your earlier prompt is still starting a project.")
  await click("button", "Let it go and start this one")
  await lands(/^\/p\/prj_[0-9A-Z]{26}\/design$/)
  await shows("Book Club")
  assert.strictEqual(twin.projects().length, 4)
  for (const [said, named] of [["A booking page for my restaurant so guests can book a table", "Restaurant"], ["🎉🎂🎈", "Untitled"]] as const) {
    act(() => navigate("/projects"))
    await click("button", "New project")
    await type("#new-prompt", said)
    await click("button", "Create project")
    await lands(/^\/p\/prj_[0-9A-Z]{26}\/design$/)
    await vi.waitFor(() => assert.strictEqual(twin.projects().at(-1)?.name, named), wait)
  }
  act(() => navigate("/projects"))
  await vi.waitFor(() => assert.includeMembers(cardNames(), ["Untitled", "Restaurant"]), wait)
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

async function followEmail(twin: ControlTwin, destination: string, email: string) {
  await twin.fetch("/auth/sign-out", { method: "POST", body: "{}" })
  const signIn = open(twin, destination)
  const back = await signInByLink(twin, email)
  await signIn()
  return open(twin, back ?? assert.fail("no sign-in link"))
}

const address = () => `${window.location.pathname}${window.location.search}`

it('Choose a plan (spec/web/index.md, "Story: Choose a plan and know what is left"; spec/billing/index.md, "Story: Choose a plan"; spec/billing/prices.md, "Story: Know what a plan gives")', async () => {
  const storage = window.localStorage
  const twin = makeControlTwin({ storage })
  const left: Array<string> = []
  const signedOut = open(twin, "/pricing")
  await shows("No Slop usage charge")
  await shows("Surplus Normal")
  await shows("Est. 83.33 points at estimated usage")
  await shows("In Plan and billing, choose Cancel plan. Your access lasts through the paid period.")
  await choose("#plan-points", "10000")
  await choose("#plan-interval", "year")
  const business = await find("a", "Choose $43,000")
  assert.strictEqual(business.getAttribute("href"), "/signin?plan=Business10000Annual")
  await choose("#plan-interval", "month")
  await choose("#plan-points", "100")
  await click("a", "Choose $25")
  await vi.waitFor(() => assert.strictEqual(address(), "/signin?plan=Pro100"), wait)
  await shows("Then you go on to pay for $25 a month on Stripe's page.")
  const chosen = await signInByLink(twin, "mara@example.com")
  assert.strictEqual(chosen, "/pricing?plan=Pro100")
  await signedOut()

  twin.failNextRead()
  const checkout = open(twin, chosen ?? "", (url) => left.push(url))
  await shows("Your plan did not load. Check your connection and retry.")
  await click("button", "Retry")
  await shows("33.33 points left")
  await shows("Your plan")
  await shows("You chose $25 a month. Pay for it on Stripe's page.")
  await click("button", "Continue to Stripe")
  await vi.waitFor(() => assert.lengthOf(left, 1), wait)
  assert.match(left[0] ?? "", /^http:\/\/slop\.localhost\/__stripe\/checkout\/cs_/)
  const back = twin.stripe(left[0] ?? "")
  assert.strictEqual(back, "/plan?checkout=done")
  act(() => navigate(back))
  await lands("/billing")
  await shows("133.33 points left")
  await shows("133.33points available")
  await shows("Next renewal adds 100 points on")
  await click("button", "Card and receipts")
  await vi.waitFor(() => assert.lengthOf(left, 2), wait)
  await click("a", "Change plan")
  await lands("/pricing")
  await shows("Move to $50")
  await click("button", "Move to Free")
  await shows("Your projects, designs, stories and versions all stay.")
  await click('[role="dialog"] button', "Keep my plan")
  await hides("Cancel your plan?")
  act(() => navigate("/billing"))
  await click("button", "Cancel plan")
  await shows("Your projects, designs, stories and versions all stay.")
  await click('button[type="submit"]', "Cancel plan")
  await shows("Asked Stripe to end Pro 100 at the end of the period you paid for. This page shows the day once Stripe confirms.")
  await shows("Your plan ends on")
  await hides("Next renewal adds 100 points on")
  await hides("Cancel your plan?")
  assert.isUndefined([...document.querySelectorAll("main button")].find((button) => button.textContent?.trim() === "Cancel plan"))
  await click("button", "Keep my plan")
  await vi.waitFor(() => assert.lengthOf(left, 3), wait)
  assert.deepStrictEqual(left.slice(1).map((url) => [url.startsWith("http://slop.localhost/__stripe/portal/"), twin.stripe(url)]), [[true, "/plan"], [true, "/plan"]])
  act(() => navigate(twin.stripe(left[2] ?? "", "Pro400")))
  await shows("Next renewal adds 400 points on")
  await hides("Your plan ends on")
  await click("button", "Card and receipts")
  await vi.waitFor(() => assert.lengthOf(left, 4), wait)
  act(() => navigate(twin.stripe(left[3] ?? "", "Pro100")))
  await shows("You move to Pro 100 on")
  await shows("Next renewal adds 100 points on")
  await hides("Next renewal adds 400 points on")
  assert.deepStrictEqual(twin.tools(), ["billing_startCheckout", "billing_openPortal", "billing_cancelPlan", "billing_openPortal", "billing_openPortal"])
  await checkout()
  const saved = storage.getItem("slop.control-twin") ?? assert.fail("no saved billing account")
  storage.setItem("slop.control-twin", JSON.stringify(JSON.parse(saved), (key, value: unknown) => key === "told" ? undefined : value))
  const restored = makeControlTwin({ storage })
  const billing = await followEmail(restored, "/plan", "mara@example.com")
  await lands("/billing")
  await shows("You move to Pro 100 on")
  await find("button", "Card and receipts")
  await billing()
  await restored.fetch("/auth/sign-out", { method: "POST", body: "{}" })
  restored.passkey("mara@example.com", presented)
  open(restored, "/plan")
  await click("button", "Sign in with passkey")
  await shows("You move to Pro 100 on")
  await lands("/billing")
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
  await shows("Small shop")
  act(() => navigate(at.replace(/design$/, "rules")))
  await lands("/projects")
  await shows("Page not found")
  act(() => navigate(stories))
  await find("article", "Join")
  await click("button", "Small shop, project menu")
  await find('[role="menuitem"]', "Version history")
  assert.deepStrictEqual({ items: [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent?.trim()), advanced: document.querySelector("[data-advanced]") }, { items: ["Rename", "Duplicate", "Version history", "Download a copy", "Delete"], advanced: null })
  await close()

  twin.signInElsewhere("mara@example.com", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")
  twin.staffRead("mara@example.com", "openSupportView", "per_staff")
  twin.published("mara@example.com", 60)
  const saved = downloads()
  const settings = open(twin, "/settings")
  await shows("slop.tech support looked at your account")
  await click("button", "Download")
  await vi.waitFor(() => assert.lengthOf(saved, 1), wait)
  const copy = JSON.parse(await (saved[0] ?? new Blob()).text()) as { readonly person: string; readonly projects: ReadonlyArray<{ readonly name: string; readonly design: { readonly doc: { readonly stories: ReadonlyArray<{ readonly title: string }> } } }> }
  assert.deepStrictEqual([copy.person, copy.projects.map((p) => p.design.doc.stories.map((story) => story.title))], ["mara@example.com", [["Join"]]])
  await click("button", "Add a passkey")
  await shows("Passkey added. You can sign in with it on this device")
  await find("button:not(:disabled)", "Add a passkey")
  assert.isNull(document.querySelector('button[aria-label^="Remove the passkey"]'))
  twin.passkey("ada@example.com", "pk_ada")
  presented = "pk_ada"
  await click("button", "Add a passkey")
  await shows("That passkey belongs to another account, so nothing changed and this device is signed out.")
  await find("button", "Email me a link")
  presented = "pk_1"
  await settings()
  await enter(twin, "mara@example.com")
  const mine = open(twin, "/settings")
  await click("button", "Add a passkey")
  await shows("Passkey added. You can sign in with it on this device")
  await click("button", "Remove")
  await shows("Passkey removed. It can no longer sign in")
  await find("button:not(:disabled)", "Add a passkey")
  assert.lengthOf(await (await twin.fetch("/auth/passkey/list-user-passkeys")).json(), 1)
  assert.isNull(document.querySelector('button[aria-label^="Remove the passkey"]'))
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

async function startShop(email: string, helper?: Helper, redirect?: (url: string) => void, now = Date.now) {
  const twin = makeControlTwin({ helper: firstShop(helper), buildByHand: true, staff: ["sam@slop.tech"], now })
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
  await vi.waitFor(() => assert.deepStrictEqual(chipTexts(), ["1This part was removedBigger", '2The heading "Plant shop"Say what we sell']), wait)
  await vi.waitFor(async () => assert.strictEqual((await inCanvas("Plant shop"))?.getAttribute("data-slop-marks"), "2"), wait)
  const project = /^\/p\/([^/]+)\//.exec(at)?.[1] ?? assert.fail("no project in the address")
  act(() => navigate(`/p/${project}/history`))
  const before = await vi.waitFor(() => versions().length || assert.fail("no versions yet"), wait)
  await type("#chat-input", "Make it all green")
  await click("button", "Send")
  await shows("Our helpers are busy right now. Any provider usage still counts. Try again in a minute.")
  await vi.waitFor(() => assert.deepStrictEqual([document.querySelector<HTMLTextAreaElement>("#chat-input")?.value, chipTexts().length], ["Make it all green", 2]), wait)
  await shows("26.66 points left")
  await type("#chat-input", "Keep it short")
  await click("button", "Send")
  await shows("Said what the shop sells")
  await vi.waitFor(() => assert.deepStrictEqual(chipTexts(), []), wait)
  await vi.waitFor(() => assert.strictEqual(versions().length, before + 1), wait)
  await shows("23.33 points left")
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
  if (turn.story === 0 && turn.cause === "StoryEdit") return { kind: "question", reply: "Where should the parcels go?" }
  const story = design.stories.find((s) => s.id === turn.story) ?? assert.fail("no story to follow")
  const linksOf = (id: number) => story.steps.find((p) => p.id === id)?.elements ?? []
  const others = design.stories.filter((s) => s.id !== story.id)
  if (turn.cause === "StoryUpdate") return changed("Updated the design for Join", design, { stories: [...others, { ...story, behind: false }] })
  const written = draft as { readonly title: string; readonly purpose: string; readonly steps: ReadonlyArray<{ readonly id?: number; readonly text: string; readonly links: ReadonlyArray<number> }> }
  if (written.steps.some((p) => p.text === "Pick a time")) return { kind: "question", reply: "Which times should people pick from?" }
  const picked = (p: (typeof written.steps)[number]) => p.id === undefined ? { text: p.text, screen: "Reviews", elements: ["review"] } : { id: p.id, text: p.text, elements: linksOf(p.id) }
  return changed("Added a Reviews screen for Join", design, {
    screens: [...design.screens, { name: "Reviews", html: '<main data-el="main"><h1 data-el="title">Reviews</h1><button data-el="review">Leave a review</button></main>' }],
    stories: [...others, { id: story.id, title: written.title, purpose: written.purpose, behind: false, steps: written.steps.map((p) => (p.links.length > 0 ? { ...(p.id === undefined ? {} : { id: p.id }), text: p.text, elements: p.links.map(String) } : picked(p))) }],
  })
}

it('Edit a story and the design follows, and a story send the helper answers with a question shows that answer beside the draft (spec/web/index.md, "Story: Write the stories and link them to the design"; spec/web/index.md, "Story: Send from the workspace"; spec/design/index.md, "Story: Write a story by hand"; spec/chat/index.md, "Story: Design by chatting")', async () => {
  const { twin } = await startShop("lee@example.com", followsTheStory)
  await showsInCanvas("Plant shop")
  await click("a", "Stories")
  await shows("Join the shop")
  await click("button", "Edit Join")
  await click("button", "Add a step")
  await vi.waitFor(() => assert.strictEqual(document.activeElement, document.querySelector('form[aria-label="Edit story"] li:last-child input')), wait)
  await type('form[aria-label="Edit story"] li:last-child input', "Get a welcome email")
  await find('button[type="submit"]', "Save and update design · actual usage")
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
  await shows('The heading "Plant shop"')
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
  await find(`${modes}[aria-pressed="true"]`, "Comment")
  await clickInCanvas("Plant shop")
  await vi.waitFor(async () => assert.include(await popover(), "Step 3 of 3: Get a welcome email"), wait)

  await click("a", "Stories")
  await click("button", "Update design · actual usage")
  await shows("Updated the design for Join")
  await hides("Design not updated yet")
  await shows("26.66 points left")
  const draftReply = () => document.querySelector('form[aria-label="Edit story"] [role="status"]')?.textContent
  const askForTimes = async () => {
    await click("button", "Edit Join")
    await click("button", "Add a step")
    await type('form[aria-label="Edit story"] li:last-child input', "Pick a time")
    await click('button[type="submit"]', "Save and update design · actual usage")
    await vi.waitFor(() => assert.strictEqual(draftReply(), "Which times should people pick from?"), wait)
  }
  await askForTimes()
  await click('form[aria-label="Edit story"] button', "Cancel")
  await vi.waitFor(() => assert.isNull(document.querySelector('form[aria-label="Edit story"]')), wait)
  await shows("23.33 points left")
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
  await click('button[type="submit"]', "Save and update design · actual usage")
  await shows("Added a Reviews screen for Join")
  await vi.waitFor(() => assert.isNull(document.querySelector('form[aria-label="Edit story"]')), wait)
  assert.include((await stepRow("Leave a review")).textContent, "Reviews")
  assert.include((await stepRow("Read the shop's name")).textContent, "Home")
  assert.notInclude(text(), "Design not updated yet")
  await shows("20.00 points left")
  assert.deepStrictEqual(twin.tools(), ["projects_create", "design_saveStory", "design_saveStory", "chat_send", "chat_send", "chat_send"])

  await askForTimes()
  const { org, project } = twin.projects()[0] ?? assert.fail("no shop")
  const draft = { title: "Shipping", purpose: "Send an order", steps: [{ text: "Pack it", links: [] }] }
  const other = await twin.fetch("/api/v1/tools/chat_send", {
    method: "POST",
    headers: { "idempotency-key": ids.make("IdemKey") },
    body: JSON.stringify({ org, project, cause: "StoryEdit", text: "", size: "Normal", story: 0, draft }),
  })
  assert.propertyVal(await other.json(), "kind", "done")
  await shows("Where should the parcels go?")
  assert.strictEqual(draftReply(), "Which times should people pick from?")
  await click("a", "Design")
  await lands(/\/design$/)
  await click("a", "Stories")
  await lands(/\/stories$/)
  await vi.waitFor(() => assert.strictEqual(draftReply(), "Which times should people pick from?"), wait)
  await click('form[aria-label="Edit story"] button', "Cancel")
  await click("button", "Edit Join")
  await find('form[aria-label="Edit story"] button', "Cancel")
  assert.isUndefined(draftReply())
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
  const card = twin.projects().find((p) => p.project === project) ?? assert.fail("no project for the design")
  await click("button", `${card.name}, project menu`)
  await click('[role="menuitem"]', "Version history")
  await lands(`/p/${project}/history`)
  await vi.waitFor(() => assert.deepStrictEqual(versions(), ['You deleted the story "Join"', "You made the shop", "Started the design"]), wait)
  await shows("Showing now")
  const older = await vi.waitFor(() => [...document.querySelectorAll<HTMLElement>('ol[aria-label="Versions, newest first"] button')].find((b) => b.textContent?.startsWith("You made the shop")) ?? assert.fail("no older version"), wait)
  act(() => older.click())
  await vi.waitFor(() => assert.include(document.querySelector('[aria-label="The version picked"]')?.textContent ?? "", "Join · 2 steps"), wait)
  const saved = downloads()
  await click("button", "Download design and stories")
  await vi.waitFor(() => assert.lengthOf(saved, 1), wait)
  const copy = JSON.parse(await (saved[0] ?? new Blob()).text()) as { readonly version: number; readonly doc: { readonly stories: ReadonlyArray<{ readonly title: string }> } }
  assert.deepStrictEqual([copy.version, copy.doc.stories.map((story) => story.title)], [1, ["Join"]])
  await click("button", "Restore this version")
  await shows("Went back to the version that made the shop")
  await vi.waitFor(() => assert.deepStrictEqual(versions(), ["You went back to the version that made the shop", 'You deleted the story "Join"', "You made the shop", "Started the design"]), wait)

  await click("button", "Undo: You went back to the version that made the shop")
  await shows("Took back: went back to the version that made the shop")
  await vi.waitFor(() => assert.strictEqual(document.querySelector('ol[aria-label="Versions, newest first"] button[aria-pressed="true"]')?.textContent?.includes('You deleted the story "Join"'), true), wait)
  await click("a", "Stories")
  await shows("No stories yet")
  await hides("Took back: went back to the version that made the shop")

  await click("button", "Undo: You deleted the story \"Join\"")
  await shows("Join the shop")
  await click("button", "Edit Join")
  await click("button", "Redo: You deleted the story \"Join\"")
  await shows("This story was deleted. Save keeps it as a new story.")
  await click("button", "Save only")
  await shows('Added the story "Join"')
  await shows("Design not updated yet")
  assert.deepStrictEqual(twin.tools(), ["projects_create", "design_deleteStory", "design_undo", "design_redo", "design_restore", "design_undo", "design_undo", "design_redo", "design_saveStory"])

  const otherTab = (version?: number) => twin.fetch(`/api/v1/tools/design_${version === undefined ? "undo" : "restore"}`, {
    method: "POST",
    headers: { "idempotency-key": ids.make("IdemKey") },
    body: JSON.stringify({ org: card.org, project, version }),
  })
  await otherTab(0)
  await shows("No stories yet")
  await otherTab()
  await find("article", "Join")
  await otherTab(1)
  await otherTab()
  const redoRestored = "Redo: You went back to the version that made the shop"
  await find("button", redoRestored)
  await click('[role="status"] button', "Undo")
  await vi.waitFor(() => assert.isNotNull(document.querySelector('[role="region"] [role="alert"]')), wait)
  await find("article", "Join")
  await shows("The design changed. Open version history to pick what to restore.")
  await find("button", 'Undo: You added the story "Join"')
  await click("button", redoRestored)
  await shows("Made again: went back to the version that made the shop")
  await shows("Join the shop")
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
  await shows("30.00 points left")
  assert.isNotNull(document.querySelector(`ol[aria-label="Conversation"] li[aria-label="You: ${prompt}"]`))
  await click(strip, "Sign up")
  await showsInCanvas("Join us")
  await click("a", "Stories")
  await find("article", "Join")
  await shows("Join the shop")
  assert.deepStrictEqual(twin.tools(), ["projects_create"])
}, 30_000)

it('Run out of trial credits and choose a plan (spec/web/index.md, "Story: Send from the workspace"; spec/web/index.md, "Story: Choose a plan and know what is left"; spec/billing/index.md, "Story: Use credits"; spec/billing/index.md, "Story: Choose a plan")', async () => {
  const left: Array<string> = []
  const { twin, at } = await startShop("noor@example.com", ({ turn, design }) => changed(`Added the ${turn.text} screen`, design, { screens: [...design.screens, screenFor(turn.text)] }), (url) => left.push(url))
  await showsInCanvas("Plant shop")
  await shows("30.00 points left")
  const sendPage = async (label: string, page: string) => {
    await type("#chat-input", page)
    const button = await find<HTMLButtonElement>("button", label)
    await vi.waitFor(() => assert.isFalse(button.disabled), wait)
    act(() => button.click())
  }
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    await sendPage("Send", `Page ${n}`)
    await shows(`Added the Page ${n} screen`)
  }
  await shows("You have used your 33.33 free points")
  await shows("Everything you made stays open and shareable, and editing text is still free.")
  await shows("0.00 points left")
  assert.isUndefined([...document.querySelectorAll("button")].find((button) => button.textContent?.trim().startsWith("Send")))

  await click("a", "See plans")
  await lands("/pricing")
  await find("a", "Back to Small shop")
  await click("button", "Choose $25")
  await vi.waitFor(() => assert.lengthOf(left, 1), wait)
  const back = twin.stripe(left[0] ?? "")
  assert.strictEqual(back, `${at}?checkout=done`)
  act(() => navigate(back))
  await lands(at)
  await shows("100.00 points left")

  await click("button", "Normal")
  const sizes = await vi.waitFor(() => [...document.querySelectorAll('[role="menuitemradio"]')].map((item) => [item.textContent?.match(/^(Normal|High)/)?.[0], item.hasAttribute("data-disabled")]), wait)
  assert.deepStrictEqual(sizes, [["Normal", false], ["High", false]])
  await shows("Estimated: 1.67 input / 8.33 output points per 1M tokens")
  press(document.querySelector('[role="menu"]') ?? assert.fail("no size menu"), "End")
  assert.match(document.activeElement?.textContent ?? "", /^High/)
  const large = await vi.waitFor(() => [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].find((item) => item.textContent?.startsWith("High")) ?? assert.fail("no High size"), wait)
  act(() => large.click())
  await sendPage("Send", "Checkout")
  await shows("Added the Checkout screen")
  await shows("90.00 points left")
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
  await shows("Small shop")
  await shows("Open sign up")
  assert.isNull(document.querySelector("#chat-input"))
  await click(modes, "Comment")
  await clickInCanvas("Fresh plants every week")
  await type("#visitor-name", "Sam O’Brien 李")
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
  await find("button", '"Fresh plants every week": Make it friendlier, from Sam O’Brien 李')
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
  await type('input[aria-label="Add someone to Studio by email"]', "cy@example.com")
  await click("button", "Add to Studio")
  await shows("Invited cy@example.com to Studio")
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
  const owning = open(twin, `/projects?team=${org}`)
  await shows("Projects of Studio")
  await vi.waitFor(() => assert.deepStrictEqual(cardNames(), ["Small shop"]), wait)
  await hides("Nothing is shared with Studio yet")
  await find("button", "Small shop, more")
  await vi.waitFor(() => assert.include(document.querySelector('main ul li iframe[sandbox=""]')?.getAttribute("srcdoc") ?? "", "Fresh plants every week"), wait)
  await owning()

  await enter(twin, "ada@example.com")
  const ada = open(twin, "/projects/shared")
  await shows("Mara · Can view")
  await shows("Changed just now")
  assert.isNull(document.querySelector('button[aria-label$=", more"]'))
  await click("a", "Small shop")
  await lands(at)
  await shows("You can view this design and comment on it.")
  assert.isNull(document.querySelector("#chat-input"))
  await vi.waitFor(() => assert.isNull(document.querySelector('ul[aria-label="Here now"]')), wait)
  assert.notInclude(text(), "Share")
  await click("button", "Ada, your account")
  await click('[role="menuitem"]', "Studio")
  await vi.waitFor(() => assert.strictEqual(address(), `/projects?team=${org}`), wait)
  await shows("Projects of Studio")
  await vi.waitFor(() => assert.deepStrictEqual(cardNames(), ["Small shop"]), wait)
  await hides("Nothing is shared with Studio yet")
  act(() => navigate("/signin#for=bo%40example.com"))
  await shows("This invitation is for bo@example.com")
  await shows("You are signed in as ada@example.com. Sign out, then sign in with bo@example.com to open what was shared with you.")
  await find("button", "Sign out")
  await click("button", "Sign out")
  twin.passkey("ada@example.com", presented)
  await click("button", "Sign in with passkey")
  await shows("You are signed in as ada@example.com. Sign out, then sign in with bo@example.com to open what was shared with you.")
  await click("button", "Sign out")
  await find("button", "Google")
  await ada()

  const returns: Array<string> = []
  const provider = open(twin, "/#signin?for=bo%40example.com", (url) => returns.push(url))
  await click("button", "Google")
  await shows("You are signed in as google@example.com. Sign out, then sign in with bo@example.com to open what was shared with you.")
  await provider()
  const callback = returns[0] ?? assert.fail("Google did not receive a callback")
  assert.notInclude(decodeURIComponent(callback), "bo@example.com")
  const returned = open(twin, callback)
  await shows("You are signed in as google@example.com. Sign out, then sign in with bo@example.com to open what was shared with you.")
  act(() => navigate(callback))
  await lands("/projects/shared")
  await shows("Nothing is shared with you yet")
  act(() => navigate("/signin#for=bo%40example.com"))
  await click("button", "Sign out")
  await type('input[aria-label="Email"]', "ada@example.com")
  await click("button", "Email me a link")
  await shows("Use bo@example.com to open what was shared with you.")
  assert.strictEqual(await signInByLink(twin, "bo@example.com"), "/projects/shared")
  await returned()

  const bo = open(twin, "/signin#for=bo%40example.com")
  await lands("/projects/shared")
  await shows("Mara · Can view")
  await click("a", "Small shop")
  await lands(at)
  await shows("You can view and comment. With a paid plan you can edit this project and use its chat.")
  assert.isNull(document.querySelector("#chat-input"))
  await bo()

  await enter(twin, "cy@example.com")
  open(twin, "/projects/shared")
  await shows("You are invited to this team. Joining is free.")
  await click("button", "Join Studio")
  await shows("You joined Studio")
  await shows("Mara · Can view")
}, 30_000)

const stagesSeen = () => [...document.querySelectorAll('ol[aria-label="Stages"] li')].map((li) => li.getAttribute("data-state"))
const linesSeen = () => [...document.querySelectorAll('ul[aria-label="What the helpers are doing"] li')].map((li) => [...li.querySelectorAll("span")].filter((s) => s.children.length === 0 && s.textContent !== "").map((s) => s.textContent).join(" "))
const topBar = (label: string) => find("header button, header a", label)

async function choosePlan(twin: ControlTwin, left: ReadonlyArray<string>) {
  act(() => navigate("/pricing"))
  await click("button", "Choose $25")
  await vi.waitFor(() => assert.lengthOf(left, 1), wait)
  act(() => navigate(twin.stripe(left[0] ?? "")))
  await shows("130.00 points left")
  await shows("Next renewal adds 100 points on")
}

async function advanced(on: boolean) {
  act(() => navigate("/settings"))
  const flip = await find<HTMLButtonElement>('button[role="switch"]', "")
  await vi.waitFor(() => assert.isFalse(flip.disabled), wait)
  if ((flip.getAttribute("aria-checked") === "true") !== on) act(() => flip.click())
  await vi.waitFor(() => assert.strictEqual(flip.getAttribute("aria-checked"), String(on)), wait)
}

it(`Create the app, follow its build, publish it and go back (spec/web/index.md, "Story: Create the app, follow its build and publish it"; spec/builds/index.md, "Story: Create the app"; spec/builds/index.md, "Story: Stop a build"; spec/hosting/index.md, "Story: Publish and go back"; spec/hosting/names.md, "Story: Name my app"; spec/web/index.md, "With Advanced mode on, each story shows the rules its app's build wrote for it, each with its state and, on request, its formal model, and before any are written says so"; spec/builds/index.md, "Story: Download the app's code"; spec/review/index.md, "Story: Take down what breaks the rules"; spec/review/index.md, "Anyone who opens the published app may report it to staff, saying what is wrong"; spec/review/index.md, "A report sent while nobody is signed in carries a puzzle the reporter's browser worked out for that page, taken once")`, async () => {
  const left: Array<string> = []
  let elapsed = 0
  const { twin, close, at } = await startShop("ines@example.com", ({ turn, design }) => changed(turn.text, design, { screens: design.screens.map((s) => (s.name === "Home" ? { ...s, html: s.html.replace(/Fresh plants every week|Hello, plant lover/, turn.text) } : s)) }), (url) => left.push(url), () => Date.now() + elapsed)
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
  await click("section button", "Create app · Est. 83.33 points")
  await type("#app-name", "paypa1")
  await click('[role="dialog"] button[type="submit"]', "Create app · Est. 83.33 points")
  await shows("That address looks like a well-known brand's.")
  await click('[role="dialog"] button', "Use my-app")
  await click('[role="dialog"] button[type="submit"]', "Create app · Est. 83.33 points")
  await shows("Creating your app")
  await click("button", "Stop")
  await click('[role="dialog"] button', "Stop")
  await shows("Make it a real app")
  await click("section button", "Create app · Est. 83.33 points")
  await shows("my-app.slop.tech is already this app's. Another address lets that one go.")
  await type("#app-name", "my-shop")
  await click('[role="dialog"] button[type="submit"]', "Create app · Est. 83.33 points")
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
  act(() => navigate("/projects"))
  await shows("Building the app")
  assert.isTrue(twin.advanceBuild(project), "beat 6")
  await shows("Preview ready")
  await hides("Building the app")
  act(() => navigate(app))
  await shows("Your preview is ready.")
  await shows("my-shop--preview.slop.tech")
  await shows("Not published yet")
  act(() => navigate(at))
  await click("header button", "Publish")
  await shows("Published")
  await topBar("Open app")
  act(() => navigate(app))
  await vi.waitFor(() => assert.deepStrictEqual([...document.querySelectorAll<HTMLAnchorElement>('a[aria-label^="See what your app keeps"]')].map((a) => a.href), ["https://my-shop--preview.slop.tech/_slop/maker?next=%2F_slop%2Fdata", "https://my-shop.slop.tech/_slop/maker?next=%2F_slop%2Fdata"]), wait)
  await click("button", "Export project")
  await find('[role="dialog"] button', "Download project")
  const exported = document.querySelector('[role="dialog"]')
  assert.deepStrictEqual([exported?.querySelector('section[aria-label="GitHub source"]') ?? null, /ZIP|JSON|source|environment|credential|repository|branch|workflow|GitHub/i.test(exported?.textContent ?? ""), [...document.querySelectorAll('[role="dialog"] button')].some((button) => button.textContent?.trim() === "Download app code")], [null, false, false])
  await click('[role="dialog"] button', "Close")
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
  await shows("Stories askedJoin")
  await shows("2, a first build, preview ready")
  await shows("Step 1Join: done")
  assert.notInclude(document.querySelector('section[aria-label="Technical detail"]')?.textContent ?? "", "PreviewReady")
  await shows("Version 1 of the design")
  const named: Array<string> = []
  const saved = downloads(named)
  await click("button", "Download app code")
  await shows("Version 1 · Preview")
  await find('[role="dialog"] section', "GitHub source")
  await click('[role="dialog"] button', "Download app code")
  await vi.waitFor(() => assert.lengthOf(saved, 1), wait)
  const code = await unzipped(saved.shift() ?? new Blob())
  assert.deepStrictEqual([named.map((each) => each.endsWith("-source-v1.zip")), code.map(([path]) => path), (JSON.parse(code[0]?.[1] ?? "{}") as { readonly name?: string }).name, code.some(([path, html]) => path === "source/screens/home.html" && html.includes("Plant shop"))], [[true], ["source/package.json", "source/screens/home.html", "source/screens/sign-up.html", "manifest.json"], "my-shop", true])
  await click('[role="dialog"] button', "Close")
  await click("header a", "Share")
  await vi.waitFor(() => assert.deepStrictEqual([...document.querySelectorAll('[role="dialog"] h3')].map((h) => h.textContent), ["App preview", "Design"]), wait)

  act(() => navigate(at))
  await type("#chat-input", "Hello, plant lover")
  await click("button", "Send")
  await showsInCanvas("Hello, plant lover")
  await type("#chat-input", "Ferns on sale")
  const words = document.querySelector<HTMLTextAreaElement>("#chat-input") ?? assert.fail("no composer")
  press(words, "Enter", { shiftKey: true })
  assert.strictEqual(words.value, "Ferns on sale")
  press(words, "Enter")
  await showsInCanvas("Ferns on sale")
  await vi.waitFor(() => assert.strictEqual(document.activeElement?.id, "chat-input"), wait)
  const undoButton = document.querySelector('header button[aria-label^="Undo"]')
  const tabs = document.querySelector("header nav")
  assert.isTrue(undoButton !== null && tabs !== null && (undoButton.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)
  await click("header button", "Undo: You ferns on sale")
  await showsInCanvas("Hello, plant lover")
  act(() => navigate(app))
  await click("button", "Technical detail")
  await click("button", "Download app code")
  await click('[role="dialog"] button', "Download app code")
  await vi.waitFor(() => assert.lengthOf(saved, 1), wait)
  assert.deepStrictEqual(await unzipped(saved.shift() ?? new Blob()), code)
  await click('[role="dialog"] button', "Close")
  act(() => navigate(at))
  await click("header button", "Update app")
  await shows("Since the app was built:")
  await shows("Hello, plant lover")
  assert.notInclude(document.querySelector('[role="dialog"]')?.textContent ?? "", "Ferns on sale")
  await click('[role="dialog"] button', "Update app · Est. 16.67 points")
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
  await click("button", "Published versions")
  await shows("Going back changes the published app. Your design, preview and what your app’s users saved stay as they are.")
  await click("button", "Publish version 2 again")
  await shows("Version 2 is published again")
  await shows("Go back to the previous version")
  assert.notInclude(text(), "Go back to version 1")
  await click("button", "Go back to the previous version")
  await shows("Back to version 1")
  await click("button", "Export project")
  await click('[role="dialog"] button', "Download app code")
  await vi.waitFor(() => assert.lengthOf(saved, 1), wait)
  const source = unzipSync(new Uint8Array(await (saved[0] ?? new Blob()).arrayBuffer()))
  assert.isTrue(Object.entries(source).some(([path, bytes]) => path.startsWith("source/screens/") && strFromU8(bytes).includes("Hello, plant lover")))
  assert.isUndefined(source["design.json"])
  await click('[role="dialog"] button', "Download project")
  await vi.waitFor(() => assert.lengthOf(saved, 2), wait)
  const archive = unzipSync(new Uint8Array(await (saved[1] ?? new Blob()).arrayBuffer()))
  const manifest = JSON.parse(strFromU8(archive["manifest.json"] ?? new Uint8Array())) as { readonly appVersion: number; readonly designRevision: number; readonly customerData: unknown }
  assert.deepStrictEqual([manifest.appVersion, manifest.designRevision, manifest.customerData], [2, 2, { status: "kept-on-slop", addresses: ["preview", "published"], included: false }])
  assert.include(text(), "and are not in this download: download them from See what your app keeps")
  assert.deepStrictEqual(archive["source/package.json"], source["source/package.json"])
  assert.include(strFromU8(archive["site/index.html"] ?? new Uint8Array()), "Hello, plant lover")
  assert.include(strFromU8(archive["stories.json"] ?? new Uint8Array()), "Join")
  assert.isTrue(twin.forgetCode(project, 2))
  await click('[role="dialog"] button', "Download app code")
  await shows("This version was built before slop.tech kept app code, so it has no code to download. Pick a newer version, or change the design and choose Update app to build one that keeps its code.")
  assert.notInclude(text(), "Update app comes with the paid plans")
  await click('[role="dialog"] button', "Download project")
  await vi.waitFor(() => assert.lengthOf(saved, 3), wait)
  const older = unzipSync(new Uint8Array(await (saved[2] ?? new Blob()).arrayBuffer()))
  const olderManifest = JSON.parse(strFromU8(older["manifest.json"] ?? new Uint8Array())) as { readonly source: string; readonly commit: unknown }
  assert.deepStrictEqual([olderManifest.source, olderManifest.commit, Object.keys(older).some((path) => path.startsWith("source/"))], ["not-kept", null, false])
  assert.include(strFromU8(older["site/index.html"] ?? new Uint8Array()), "Hello, plant lover")
  await click('[role="dialog"] button', "Close")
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
  await click('[role="dialog"] button', "Update app · Est. 16.67 points")
  await shows("Updating your app")
  await click("button", "Stop")
  await click('[role="dialog"] button', "Stop")
  await shows("Stopped. Actual usage is charged.")
  await click("main button", "Update app · Est. 16.67 points")
  await click('[role="dialog"] button', "Update app · Est. 16.67 points")
  await shows("Updating your app")
  assert.isTrue(twin.failBuild(project))
  await shows("Something went wrong.")
  await shows("Actual usage is charged, and your preview and published app are as they were.")
  act(() => navigate(`${at}?dialog=share`))
  await type("#share-Design-email", "vi@example.com")
  await click('button[type="submit"]', "Invite")
  await shows("vi@example.com can view the design")
  await reopened()
  await enter(twin, "vi@example.com")
  const viewing = open(twin, app)
  await shows("Something went wrong.")
  assert.deepStrictEqual([...document.querySelectorAll('section[role="alert"] button')].map((b) => b.textContent), [])
  await shows("my-shop--preview.slop.tech")
  assert.isNull(document.querySelector('a[aria-label="Open the preview"], a[href^="https://my-shop--preview"]'))
  await shows("Ask the owner to invite you to the preview.")
  assert.isNotNull(document.querySelector('ol[aria-label="This app"]'))
  act(() => navigate("/projects/shared"))
  await shows("Ines · Can view")
  await shows("Changed")
  assert.notInclude(text(), "The build failed")
  const unavailable = async () => {
    await shows("You can’t report this page")
    assert.isNull(document.querySelector('#page-report-why, section[aria-label="The page reported"]'))
    assert.notInclude(text(), "Made by Ines")
  }
  act(() => navigate("/report?page=my-shop--preview.slop.tech"))
  await unavailable()
  await viewing()
  const ticket = "/api/v1/preview-ticket?host=my-shop--preview.slop.tech&nonce=n1"
  await twin.fetch("/auth/sign-out", { method: "POST", body: "{}" })
  const invited = open(twin, `/signin?next=${encodeURIComponent(ticket)}`, (url) => left.push(url))
  assert.strictEqual(await signInByLink(twin, "vi@example.com"), ticket)
  await invited()
  const returning = open(twin, `/signin?next=${encodeURIComponent(ticket)}`, (url) => left.push(url))
  await vi.waitFor(() => assert.strictEqual(left.at(-1), ticket), wait)
  await returning()
  const elsewhere = open(twin, `/signin?next=${encodeURIComponent("//elsewhere.example/x")}`, (url) => left.push(url))
  await lands("/projects")
  assert.strictEqual(left.at(-1), ticket)
  await elsewhere()
  const back = await followEmail(twin, app, "ines@example.com")
  await lands(app)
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
  await click("button", "Technical detail")
  await shows("Preview live")
  assert.notInclude(document.querySelector('section[aria-label="Technical detail"]')?.textContent ?? "", "Download app code")
  await click("button", "Export project")
  await shows("Every version of the app was taken down, so its code can’t be downloaded.")
  await click('[role="dialog"] button', "Close")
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
    assert.notInclude(text(), "Download app code")
  }
  assert.isTrue(twin.endSubscription("ines@example.com"))
  await topBar("See plans")
  act(() => navigate(app))
  await click("main a", "See plans")
  await lands("/pricing")
  await back()

  assert.isTrue(twin.reinstate(project, "ThePublished"))
  const report = "/report?page=plant-shop.slop.tech"
  const owner = open(twin, report)
  await shows("This is your own app")
  assert.isNull(document.querySelector("#page-report-why"))
  await owner()
  await twin.fetch("/auth/sign-out", { method: "POST", body: "{}" })
  const earlier = open(twin, report)
  await type("#page-report-why", "An issue in the previous version")
  await enter(twin, "ines@example.com")
  assert.isTrue(twin.reinstate(project, "ThePreview"))
  const org = twin.projects().find((p) => p.project === project)?.org
  const published = await twin.fetch("/api/v1/tools/hosting_publish", { method: "POST", headers: { "idempotency-key": ids.make("IdemKey") }, body: JSON.stringify({ org, project }) })
  assert.propertyVal(await published.json(), "kind", "done")
  await twin.fetch("/auth/sign-out", { method: "POST", body: "{}" })
  await click('button[type="submit"]', "Send report")
  await shows("This page changed while you were writing.")
  assert.strictEqual(document.querySelector<HTMLTextAreaElement>("#page-report-why")?.value, "An issue in the previous version")
  await earlier()

  let missingReceipt = true
  let refusedOnce = true
  let lostConfirmation = true
  const reporting = open({
    ...twin,
    fetch: async (input, init) => {
      if (refusedOnce && typeof input === "string" && input.endsWith("/api/v1/page/report")) {
        refusedOnce = false
        return new Response(JSON.stringify({ error: "sign_in", detail: "Sign in as someone invited to this preview to report it." }), { status: 403 })
      }
      const response = await twin.fetch(input, init)
      if (missingReceipt && typeof input === "string" && input.includes("/api/v1/page?host=")) {
        missingReceipt = false
        return new Response(JSON.stringify({ address: "plant-shop.slop.tech", app: "Shop", maker: "Ines", part: "published" }))
      }
      if (lostConfirmation && typeof input === "string" && input.endsWith("/api/v1/page/report")) {
        lostConfirmation = false
        return new Response(JSON.stringify({ reported: false }))
      }
      return response
    },
  }, report)
  await find("h1", "Report this page")
  await find("button", "Retry")
  assert.isNull(document.querySelector("#page-report-why"))
  await click("button", "Retry")
  await shows("Made by Ines")
  await shows("plant-shop.slop.tech")
  assert.isNull(document.querySelector('a[href^="/signin"]'))
  await type("#page-report-why", "It asks for card numbers")
  await click('button[type="submit"]', "Send report")
  await shows("slop.tech can’t take a report about this page from you.")
  assert.notInclude(text(), "The page may have changed")
  assert.strictEqual(document.querySelector<HTMLTextAreaElement>("#page-report-why")?.value, "It asks for card numbers")
  await click('button[type="submit"]', "Send report")
  await shows("We couldn’t confirm your report.")
  assert.strictEqual(document.querySelector<HTMLTextAreaElement>("#page-report-why")?.value, "It asks for card numbers")
  await click('button[type="submit"]', "Send report")
  await shows("Thank you. slop.tech will look at it.")
  await reporting()
  await enter(twin, "sam@slop.tech")
  const reported = open(twin, "/staff/reports")
  await vi.waitFor(() => assert.include(document.querySelector('table[aria-label="Reports"] tbody')?.textContent ?? "", "The published appIt asks for card numbers"), wait)
  assert.lengthOf(document.querySelectorAll('table[aria-label="Reports"] tbody tr'), 1)
  await reported()

  const preview = "plant-shop--preview.slop.tech"
  const choosePreview = async (audience: "Anyone" | "Invited") => {
    const response = await twin.fetch("/api/v1/tools/review_choose", {
      method: "POST",
      headers: { "idempotency-key": ids.make("IdemKey") },
      body: JSON.stringify({ org, project, part: "AppPreview", audience }),
    })
    assert.propertyVal(await response.json(), "kind", "done")
  }
  await enter(twin, "ines@example.com")
  await choosePreview("Anyone")
  await twin.fetch("/auth/sign-out", { method: "POST", body: "{}" })
  const priorAudience = open(twin, `/report?page=${preview}`)
  await type("#page-report-why", "An issue before the preview was closed")
  for (let change = 0; change < 2; change++) {
    await enter(twin, "ines@example.com")
    await choosePreview("Invited")
    await choosePreview("Anyone")
    await twin.fetch("/auth/sign-out", { method: "POST", body: "{}" })
    await click('button[type="submit"]', "Send report")
    await vi.waitFor(() => assert.strictEqual(document.querySelector<HTMLTextAreaElement>("#page-report-why")?.disabled, false), wait)
    await shows("This page changed while you were writing.")
    assert.strictEqual(document.querySelector<HTMLTextAreaElement>("#page-report-why")?.value, "An issue before the preview was closed")
  }
  act(() => navigate(report))
  await vi.waitFor(() => assert.strictEqual(document.querySelector<HTMLTextAreaElement>("#page-report-why")?.value, ""), wait)
  assert.notInclude(text(), "This page changed while you were writing.")
  await priorAudience()

  const submits: Array<{ status: number; key: string }> = []
  const previewReport = open({
    ...twin,
    fetch: async (input, init) => {
      const response = await twin.fetch(input, init)
      if (typeof input === "string" && input.includes("/api/v1/page/puzzle?") && submits.length < 3) elapsed += 5 * 60_000
      if (typeof input === "string" && input.endsWith("/api/v1/page/report")) {
        submits.push({ status: response.status, key: new Headers(init?.headers).get("idempotency-key") ?? assert.fail("missing report key") })
      }
      return response
    },
  }, `/report?page=${preview}`)
  await type("#page-report-why", "The preview impersonates another shop")
  await click('button[type="submit"]', "Send report")
  await vi.waitFor(() => assert.strictEqual(document.querySelector<HTMLTextAreaElement>("#page-report-why")?.disabled, false), wait)
  assert.deepStrictEqual(submits.map((submit) => submit.status), [400, 400])
  await click('button[type="submit"]', "Send report")
  await shows("Thank you. slop.tech will look at it.")
  await previewReport()
  assert.deepStrictEqual(submits.map((submit) => submit.status), [400, 400, 400, 200])
  assert.strictEqual(new Set(submits.map((submit) => submit.key)).size, 1)
  await enter(twin, "lee@example.com")
  let attempts = 0
  const lapsed = open({
    ...twin,
    fetch: (input, init) => {
      if (typeof input === "string" && input.endsWith("/api/v1/page/report")) {
        attempts += 1
        if (attempts === 1) return twin.fetch(input, { ...init, body: JSON.stringify({ host: preview, why: "" }) })
        const headers = new Headers(init?.headers)
        headers.set("cf-connecting-ip", "2001:db8:90:1::1")
        return twin.fetch(input, { ...init, headers })
      }
      return twin.fetch(input, init)
    },
  }, `/report?page=${preview}`)
  await type("#page-report-why", "Its sign-in ended while I wrote this")
  await click('button[type="submit"]', "Send report")
  await vi.waitFor(() => assert.strictEqual(document.querySelector<HTMLTextAreaElement>("#page-report-why")?.disabled, false), wait)
  assert.strictEqual(attempts, 1)
  await twin.fetch("/auth/sign-out", { method: "POST", body: "{}" })
  await click('button[type="submit"]', "Send report")
  await shows("Thank you. slop.tech will look at it.")
  await lapsed()
  const card: unknown = await (await twin.fetch(`/api/v1/page?host=${preview}`)).json()
  const receipt = typeof card === "object" && card !== null && "receipt" in card ? card.receipt : assert.fail("no preview receipt")
  const proofFor = async (host = preview) => solvePuzzle(Schema.decodeUnknownSync(PuzzleGiven)(await (await twin.fetch(`/api/v1/page/puzzle?host=${host}`)).json()))
  const reportWith = (why: string, proof: string | undefined, ip = "2001:db8:90:1::2") => twin.fetch("/api/v1/page/report", {
    method: "POST",
    headers: { "idempotency-key": ids.make("IdemKey"), "cf-connecting-ip": ip },
    body: JSON.stringify({ host: preview, receipt, why, ...(proof === undefined ? {} : { proof }) }),
  })
  assert.strictEqual((await reportWith("No puzzle worked out", undefined)).status, 400)
  assert.strictEqual((await reportWith("Puzzle for another page", await proofFor("plant-shop.slop.tech"))).status, 400)
  assert.isTrue((await reportWith("Same place with another address and reason", await proofFor())).ok)
  let proof = ""
  for (let n = 1; n <= 199; n++) {
    proof = await proofFor()
    assert.isTrue((await reportWith(`Another preview report ${n}`, proof, `192.0.2.${n}`)).ok)
  }
  assert.strictEqual((await reportWith("The same puzzle again", proof)).status, 400)
  await enter(twin, "sam@slop.tech")
  const allReports = open(twin, "/staff/reports")
  await vi.waitFor(() => assert.lengthOf(document.querySelectorAll('table[aria-label="Reports"] tbody tr'), 202), wait)
  await shows("The previewThe preview impersonates another shop")
  await shows("The published appIt asks for card numbers")
  await click('table[aria-label="Reports"] a', "Small shop")
  await type("#staff-reason", "Check the earliest report about this shop")
  await click("button", "Open the project")
  await shows("the preview: The preview impersonates another shop")
  await shows("the published app: It asks for card numbers")
  await allReports()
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
  await click("section button", "Create app · Est. 83.33 points")
  await type("#app-name", "dana-plants")
  await click('[role="dialog"] button[type="submit"]', "Create app · Est. 83.33 points")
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
  await shows("Almost there. Add the record below.")
  await standsAt("We keep looking for the record below, and switch the domain on as soon as we see it.")
  await standsAt("Setting up")
  await find('section[aria-label="Where the domain stands"] strong', "www.dana-plants.com")
  await shows("1. Add this record where dana-plants.com is managed")
  await shows("Name, or Host")
  await shows("Value, or Points to")
  await shows("origin.slop.tech")
  await shows("2. Send dana-plants.com to www.dana-plants.com")
  await shows("Forward dana-plants.com to https://www.dana-plants.com. Where the domain is managed, look for Forwarding or Redirect.")
  assert.notInclude(text(), "shown here")
  await click("button", "Copy the steps to send someone")
  await vi.waitFor(async () => assert.include(await navigator.clipboard.readText(), "At Cloudflare, set its Proxy status to DNS only.\n2. Forward dana-plants.com to https://www.dana-plants.com."), wait)
  assert.notInclude(text(), "DNS settings")
  await click("button", "Where do I add it?")
  await shows("GoDaddy:")
  await shows("Cloudflare: the domain, then DNS, then Records, then Add record, with Proxy status set to DNS only.")
  await shows("Somewhere else:")
  assert.isTrue(twin.domainSeen(project))
  await standsAt("Active")
  await standsAt("Your app will answer at www.dana-plants.com once you publish it, and dana-plants.slop.tech will send visitors there.")
  act(() => navigate(app))
  await shows("Publishing opens it to anyone at www.dana-plants.com.")
  await click('ol[aria-label="Your app"] button', "Publish")
  await vi.waitFor(() => assert.strictEqual(document.querySelector<HTMLAnchorElement>('a[aria-label="Open the published app"]')?.href, "https://www.dana-plants.com/"), wait)
  act(() => navigate(at))
  await vi.waitFor(() => assert.strictEqual([...document.querySelectorAll<HTMLAnchorElement>("a")].find((a) => a.textContent?.trim() === "Open app")?.href, "https://www.dana-plants.com/"), wait)
  act(() => navigate(app))
  await click("a", "Manage")
  await lands(domain)
  await standsAt("Your app answers at www.dana-plants.com, and dana-plants.slop.tech sends visitors there.")
  await click("button", "Stop using this domain")
  await shows("Your app stays at its slop.tech address.")
  await click('[role="dialog"] button', "Stop using it")
  await standsAt("No domain yet")

  await shows("it renews each year at cost, with a reminder first. It is registered in your name")
  await type("#find-domain", "danaplants")
  await click('button[type="submit"]', "Search")
  await click("button", "Buy danaplants.com for $12 a year")
  await vi.waitFor(() => assert.lengthOf(left, 2), wait)
  act(() => navigate(twin.stripe(left[1] ?? "")))
  await lands(domain)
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
  await shows("It is registered in your name, so you can take it to another company at any time")
  assert.notInclude(text(), "give them this transfer code")
  await click("button", "Get the transfer code")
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
  await click("section button", "Create app · Est. 83.33 points")
  await type("#app-name", "leaf-shop")
  await click('[role="dialog"] button[type="submit"]', "Create app · Est. 83.33 points")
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
  await vi.waitFor(() => assert.include(document.querySelector('table[aria-label="Failed builds"]')?.textContent ?? "", "Small shop"), wait)
  assert.notInclude(document.querySelector('table[aria-label="Failed builds"]')?.textContent ?? "", "prj_")
  assert.include(document.querySelector('table[aria-label="Failed builds"] thead')?.textContent ?? "", "Stopped at")
  const stoppedAt = document.querySelector('table[aria-label="Failed builds"] tbody tr td:last-child')?.textContent ?? ""
  assert.notStrictEqual(stoppedAt, "")
  await click("a", "build-1")
  await lands("/staff/record")
  await shows("Why are you opening this?")
  await shows("Small shop")
  const opens = await find<HTMLButtonElement>("button", "Open the records")
  assert.isTrue(opens.disabled)
  await type("#staff-reason", "   ")
  assert.isTrue((await find<HTMLButtonElement>("button", "Open the records")).disabled)
  await type("#staff-reason", "Dana asked why her build failed")
  await click("button", "Open the records")
  await vi.waitFor(() => assert.include(document.querySelector('section[aria-label="Log"]')?.textContent ?? "", `1. ${stoppedAt}`), wait)
  await click("button", "Open the helpers' logs")
  await shows("No helper kept a log for this build.")
  await click("button", "Open call-1")
  await shows("Plan the build")
  await click("a", "The project")
  await lands("/staff/project")
  await find("h1", "Small shop")
  assert.notInclude(text(), "Why are you opening this?")
  await shows("Build 1: something went wrong.")
  await vi.waitFor(() => assert.include(document.querySelector('table[aria-label="Sends of this project"]')?.textContent ?? "", `${project}/turn-1`), wait)
  assert.deepStrictEqual([...document.querySelectorAll('table[aria-label="Sends of this project"] th')].map((th) => th.textContent), ["Send", "Who", "Size", "Outcome", "Points used", "Model requests"])
  await find("a", "build-1")
  await shows("Nothing up")
  const owner = await vi.waitFor(() => document.querySelector<HTMLAnchorElement>('dd a[href^="/staff/person"]') ?? assert.fail("no owner link"), wait)
  assert.include(owner.href, "opening=")
  await click("a", "Find")
  await type("#staff-find", ids.make("PersonId"))
  await click('button[type="submit"]', "Find")
  await shows("Nothing matches that.")
  await type("#staff-find", "dana@example.com")
  await click('button[type="submit"]', "Find")
  await lands("/staff/person")
  await type("#staff-reason", "Dana asked about her plan")
  await click("button", "Open their account")
  await shows("dana@example.com")
  await shows("$25 plan.")
  await vi.waitFor(() => assert.lengthOf(document.querySelectorAll('ul[aria-label="Their projects"] a[href^="/staff/project"]'), 1), wait)
  await vi.waitFor(() => assert.include(document.querySelector('table[aria-label="Their builds"]')?.textContent ?? "", "Something went wrong"), wait)
  const person = `${window.location.pathname}${window.location.search}`
  await click("button", "Suspend account")
  await shows("Their published apps stay up; take one down from its project page.")
  const suspends = await find<HTMLButtonElement>('[role="dialog"] button[type="submit"]', "Suspend account")
  assert.isTrue(suspends.disabled)
  await type("#suspend-why", "it sends spam")
  await click('[role="dialog"] button[type="submit"]', "Suspend account")
  await shows("Paused: it sends spam")

  await click("a", "Cost")
  await lands("/staff/cost")
  await vi.waitFor(() => assert.include(document.querySelector('table[aria-label="By plan"]')?.textContent ?? "", "$25 plan"), wait)
  await vi.waitFor(() => assert.include([...document.querySelectorAll<HTMLAnchorElement>('table[aria-label="Paid against cost"] a[href^="/staff/person"]')].map((a) => a.textContent).join(" "), "Dana"), wait)
  await shows("what their apps keep is below, apart")
  await shows("No address has been measured yet. Each is measured the next time it saves something.")
  await shows("Not measured: the requests, compute time and traffic built apps use")

  await click("a", "Reserved names")
  await type("#staff-name", "pay pal")
  await shows("Use letters, digits and single hyphens, as in an address.")
  assert.isTrue((await find<HTMLButtonElement>('button[type="submit"]', "Reserve")).disabled)
  await type("#staff-name", "leaf-shop")
  await shows("An app has that name.")
  await type("#staff-name", "slop-shop")
  await click('button[type="submit"]', "Reserve")
  await vi.waitFor(() => assert.include(document.querySelector('ul[aria-label="Reserved names"]')?.textContent ?? "", "slop-shop"), wait)
  await click("button", "Free the name slop-shop")
  await shows("No names are reserved.")
  await staff()

  await enter(twin, "dana@example.com")
  const dana = open(twin, `${app}/domain`)
  await vi.waitFor(() => {
    assert.include(text(), "Your account is paused: it sends spam")
    assert.include(document.querySelector('section[aria-label="Where the domain stands"]')?.textContent ?? "", "No domain yet")
    assert.isNull(document.querySelector(".h-32.rounded-xl"))
  }, wait)
  assert.isNull(document.querySelector("#own-domain"))
  assert.notInclude(text(), "Create the app first")
  act(() => navigate("/projects"))
  await shows("Your account is paused: it sends spam")
  for (const page of ["/", "/privacy"]) {
    act(() => navigate(page))
    await shows("Your account is paused: it sends spam")
  }
  act(() => navigate("/settings"))
  await shows("Your account is paused: it sends spam")
  await shows("slop.tech support opened a record of yours")
  await shows("slop.tech support looked at your account")
  assert.notInclude(text(), "slop.tech support looked at one of your projects")
  await shows("Dana asked about her plan")
  assert.notInclude(text(), "org_")
  assert.lengthOf([...document.querySelectorAll("li")].filter((li) => li.textContent?.startsWith("slop.tech support opened a record of yours")), 1)
  await dana()

  await enter(twin, "sam@slop.tech")
  const again = open(twin, person)
  await click("button", "Reinstate")
  await find("button", "Suspend account")
  await click("a", "Find")
  await type("#staff-find", "build-1")
  await click('button[type="submit"]', "Find")
  await lands("/staff/record")
  await shows(`Records of build-1`)
  await click("a", "Find")
  await type("#staff-find", project)
  await click('button[type="submit"]', "Find")
  await lands("/staff/project")
  await shows("Open a project")
  await shows("Small shop")
  await type("#staff-reason", "Dana asked what her first message did")
  await click("button", "Open the project")
  await find("h1", "Small shop")
  await click("a", `${project}/turn-1`)
  await lands("/staff/record")
  await type("#staff-reason", "Dana asked what her first message did")
  await click("button", "Open the records")
  await shows("points used:")
  await click("button", "Open turn-call-1")
  await shows("A small shop that sells house plants")
  await again()

  await enter(twin, "dana@example.com")
  open(twin, "/projects")
  await shows("New project")
  await hides("Your account is paused")
}, 60_000)
