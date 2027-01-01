// spec/handoff/index.md, "Story: Connect the agent I already use"; spec/handoff/index.md, "Sign-in from a terminal shows a device code, and only the person confirms it"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/identity/index.md, "Story: Work as a team"; spec/prd/index.md, "Story: Follow a link both ways"; spec/review/index.md, "Story: Share a prototype with a client"; spec/chat/index.md, "Story: Talk to one chat per project"; spec/builds/index.md, "Story: Try it on a device I don't own"
// @vitest-environment happy-dom
import { assert, it } from "@effect/vitest"
import { offerPrice, workspaceTiers } from "@vc/billing"
import { ids, reservedSlugs } from "@vc/kit"
import { ManagedRuntime } from "effect"
import { DetachedWindowAPI } from "happy-dom"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, onTestFinished, vi } from "vitest"
import { App } from "../src/App.tsx"
import { navigate } from "../src/location.ts"
import { href, orgPlaces, type Pattern, routes } from "../src/routes.ts"
import { signedOut } from "../src/signedOut.vibe"

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mounted: Array<() => Promise<void>> = []

afterEach(async () => {
  for (const unmount of mounted.splice(0)) await unmount()
})

const here = () => `${window.location.pathname}${window.location.search}${window.location.hash}`

const open = (to: string) => {
  const runtime = ManagedRuntime.make(signedOut)
  navigate(to, { replace: true })
  const host = document.createElement("div")
  document.body.append(host)
  const root = createRoot(host)
  act(() => root.render(<App runtime={runtime} />))
  const close = async () => {
    act(() => root.unmount())
    host.remove()
    await runtime.dispose()
  }
  mounted.push(close)
  const text = () => document.body.textContent ?? ""
  const shows = async (words: string) => {
    await act(vi.dynamicImportSettled)
    await vi.waitFor(() => assert.include(text(), words), { timeout: 2000 })
  }
  const lands = (address: string) => vi.waitFor(() => assert.strictEqual(here(), address), { timeout: 2000 })
  return { text, shows, lands, close: () => close().then(() => void mounted.splice(mounted.indexOf(close), 1)) }
}

const typeCode = (code: string) => {
  const input = document.querySelector<HTMLInputElement>("#device-code") ?? assert.fail("no code field")
  act(() => {
    Reflect.set(HTMLInputElement.prototype, "value", code, input)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
  const form = input.closest("form") ?? assert.fail("the code field is in no form")
  act(() => void form.requestSubmit())
}

const journey = 60_000

it(`Connect the agent I already use: home shows slop.tech branding, Open in your agent deeplinks below the chat with inline prices, examples and no header Pricing/agent link, or Open app button, and device codes keep a way back only to this site (spec/handoff/index.md, "Story: Connect the agent I already use"; spec/handoff/index.md, "Sign-in from a terminal shows a device code, and only the person confirms it"; spec/projects/index.md, "Story: Start a project from a prompt")`, async () => {
  const browser = "happyDOM" in window && window.happyDOM instanceof DetachedWindowAPI ? window.happyDOM : assert.fail("No test browser")
  const before = window.location.href
  onTestFinished(() => browser.setURL(before))
  browser.setURL("https://slop.tech")
  const home = open("/")
  await home.shows("Open in your agent")
  await vi.waitFor(() => assert.strictEqual(document.title, "slop.tech"))
  assert.notInclude(home.text(), "VibeCloud")
  assert.notInclude(home.text(), "per builder, a month")
  assert.notInclude(home.text(), "$15")
  assert.notMatch(home.text(), /\$(25|50|100)\b|workspace \/ month|\bpoints?\b/i)
  assert.isNull(document.querySelector('#plans, [aria-label="Workspace plans"]'))
  assert.strictEqual(document.querySelector('footer a[href="/pricing"]')?.textContent, "Pricing")
  assert.deepStrictEqual([...document.querySelectorAll<HTMLAnchorElement>('a[href^="/examples/"]')].map((link) => link.pathname), [
    "/examples/feed", "/examples/cash", "/examples/operator",
  ])
  assert.isNull(document.querySelector("figure"))

  const header = document.querySelector("header") ?? assert.fail("no header")
  assert.include(header.textContent ?? "", "slop.tech")
  assert.isNull(header.querySelector('a[href="/connect"]'))
  assert.isNull(header.querySelector('a[href="/pricing"]'))
  assert.notInclude(header.textContent ?? "", "Use your agent")
  assert.notInclude(header.textContent ?? "", "Connect your agent")
  assert.notInclude(header.textContent ?? "", "Pricing")
  assert.notInclude(header.textContent ?? "", "Open app")
  assert.notInclude(header.textContent ?? "", "Start free")
  assert.deepStrictEqual(
    [...header.querySelectorAll<HTMLAnchorElement>("nav a")].map((a) => [a.textContent?.trim(), a.getAttribute("href")]),
    [["Sign in", "/signin?mode=in"]],
  )

  const agentSection = () => document.querySelector('section[aria-labelledby="open-in-agent-heading"]') ?? assert.fail("no agent deeplink section")
  const promptForm = document.querySelector("main form") ?? assert.fail("no prompt form")
  assert.isTrue(Boolean(promptForm.compareDocumentPosition(agentSection()) & Node.DOCUMENT_POSITION_FOLLOWING))

  const walkthrough = document.querySelector("#how") ?? assert.fail("no walkthrough")
  assert.isTrue(Boolean(agentSection().compareDocumentPosition(walkthrough) & Node.DOCUMENT_POSITION_FOLLOWING))
  assert.include(agentSection().textContent ?? "", "Grok Build opens Cursor. ChatGPT Desktop opens Codex.")

  const verifyLinks = (prompt: string) => {
    const encoded = encodeURIComponent(prompt)
    const anchors = [...agentSection().querySelectorAll<HTMLAnchorElement>("a")]
    assert.deepStrictEqual(anchors.map((a) => [a.textContent?.trim(), a.getAttribute("href")]), [
      ["Claude Desktop", `claude://claude.ai/new?q=${encoded}`],
      ["Antigravity Desktop", `antigravity://open?prompt=${encoded}`],
      ["Grok Build", `cursor://anysphere.cursor-deeplink/prompt?text=${encodeURIComponent(encoded)}`],
      ["ChatGPT Desktop", `codex://threads/new?prompt=${encoded}&mode=chat`],
    ])
    return anchors[0] ?? assert.fail("No launcher")
  }
  const typeDraft = (text: string) => {
    const input = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="What do you want to build?"]') ?? assert.fail("no prompt textarea")
    act(() => {
      Reflect.set(HTMLTextAreaElement.prototype, "value", text, input)
      input.dispatchEvent(new Event("input", { bubbles: true }))
    })
  }
  verifyLinks("Connect to https://slop.tech and help me build an app.")
  typeDraft("Yoga studio booking")
  const savedHint = "We’ll keep your draft in this tab while you sign in."
  assert.include(home.text(), savedHint)
  const handoff = "Connect to https://slop.tech and build: Yoga studio booking"
  const claude = verifyLinks(handoff)
  const file = document.querySelector<HTMLInputElement>('input[type="file"]') ?? assert.fail("no file input")
  Object.defineProperty(file, "files", { configurable: true, value: [new File(["Private notes"], "notes.txt", { type: "text/plain" })] })
  act(() => void file.dispatchEvent(new Event("change", { bubbles: true })))
  assert.isTrue(file.disabled)
  assert.notInclude(home.text(), savedHint)
  await home.shows("Only text goes to your agent.")
  assert.isFalse(file.disabled)
  verifyLinks(handoff)
  const permission = await navigator.permissions.query({ name: "clipboard-write" as PermissionName })
  const previous = permission.state
  const launch = async (launcher: HTMLAnchorElement) => {
    launcher.addEventListener("click", (event) => event.preventDefault(), { once: true })
    await act(async () => {
      launcher.click()
      await Promise.resolve()
    })
  }
  try {
    Reflect.set(permission, "state", "denied")
    await launch(claude)
    const fallback = agentSection().querySelector("textarea") ?? assert.fail("no manual prompt")
    assert.isTrue(fallback.readOnly)
    assert.strictEqual(fallback.value, handoff)
    assert.notInclude(agentSection().textContent ?? "", "Prompt copied")
  } finally {
    Reflect.set(permission, "state", previous)
  }
  await launch(claude)
  assert.strictEqual(await navigator.clipboard.readText(), handoff)
  assert.include(agentSection().textContent ?? "", "Prompt copied")
  assert.isNull(agentSection().querySelector("textarea"))
  typeDraft("Second draft")
  assert.notInclude(agentSection().textContent ?? "", "Prompt copied")
  const example = document.querySelector<HTMLAnchorElement>('a[href="/examples/feed"]') ?? assert.fail("no example")
  act(() => example.click())
  assert.strictEqual(here(), "/examples/feed")
  const gallery = document.querySelector<HTMLAnchorElement>('a[href="/#made"]') ?? assert.fail("no way back to the gallery")
  act(() => gallery.click())
  await home.shows("Explore projects")
  assert.strictEqual(here(), "/#made")
  assert.strictEqual(document.activeElement?.id, "made")
  assert.strictEqual(document.querySelector<HTMLTextAreaElement>("#app-brief")?.value, "Second draft")
  const remove = document.querySelector<HTMLButtonElement>('button[aria-label="Remove notes.txt"]') ?? assert.fail("missing attached file")
  act(() => remove.click())
  assert.notInclude(agentSection().textContent ?? "", "Only text goes to your agent.")
  await home.close()

  const org = ids.make("OrgId")
  const authLink = `a[data-story='spec/identity/index.md, "Story: Sign in and stay signed in"'][data-quint="signIn"]`
  for (const [requested, destination] of [
    [`org=${org}&agent=codex&step=project`, `org=${org}&agent=codex&step=project`],
    ["agent=codex&step=organization", "agent=codex&step=organization"],
    [`org=${org}&agent=codex&agent=claude&step=bogus&mode=in&mode=in&next=https://example.org`, `org=${org}`],
  ] as const) {
    const start = open(`/start?${requested}`)
    await start.shows("Start free")
    const signIn = document.querySelector<HTMLAnchorElement>(`header nav ${authLink}`) ?? assert.fail("missing Sign in")
    assert.strictEqual(signIn.textContent, "Sign in")
    assert.strictEqual(signIn.getAttribute("href"), `/start?${destination}&mode=in`)
    act(() => signIn.click())
    await start.shows("Sign in with passkey")
    await start.shows("Second draft")
    const signUp = document.querySelector<HTMLAnchorElement>(`main ${authLink}`) ?? assert.fail("missing Sign up")
    assert.strictEqual(signUp.textContent, "Sign up")
    act(() => signUp.click())
    await start.lands(`/start?${destination}`)
    await start.shows("Start free")
    assert.notInclude(start.text(), "Sign in with passkey")
    await start.close()
  }
  for (const requested of ["org=invalid", `org=${org}&org=${org}`, `org=${org}&step=organization`]) {
    const invalid = open(`/start?${requested}&mode=in`)
    await invalid.shows("Invalid organization link")
    assert.isNull(document.querySelector("form"))
    await invalid.close()
  }

  for (const [address, target] of [
    ["https://staging.slop.tech", "https://staging.slop.tech"],
    ["https://staging.slop.tech.example.com", "https://slop.tech"],
  ] as const) {
    browser.setURL(address)
    const page = open("/")
    await page.shows("Open in your agent")
    typeDraft("My workspace")
    const prompt = `Connect to ${target} and build: My workspace`
    await launch(verifyLinks(prompt))
    await vi.waitFor(async () => assert.strictEqual(await navigator.clipboard.readText(), prompt))
    await page.close()
    const setup = open("/connect?agent=codex")
    if (address === target) {
      await setup.shows(`${target}/mcp`)
      await setup.shows(`slop connect codex --url ${target}`)
      const connect = document.querySelector<HTMLButtonElement>('button[aria-label^="Copy slop connect codex "]') ?? assert.fail("no command to copy")
      await act(async () => {
        connect.click()
        await Promise.resolve()
      })
      assert.strictEqual(connect.getAttribute("aria-label"), "Copied")
      assert.strictEqual(await navigator.clipboard.readText(), `slop connect codex --url ${target} --open`)
    } else {
      await vi.waitFor(() => assert.isNotNull(document.querySelector(`a[href="${target}/connect?agent=codex"]`)))
      assert.notInclude(setup.text(), address)
    }
    await setup.close()
  }
  browser.setURL(before)

  const unknown = open("/signin?code=HBRK-4471&agent=codex")
  await unknown.shows("That code is wrong or expired. Run the command again.")
  assert.notInclude(unknown.text(), "wants to")
  assert.strictEqual(document.querySelector<HTMLInputElement>("#device-code")?.value, "")
  typeCode("hbrk4471")
  assert.strictEqual(here(), "/signin?code=HBRK-4471&agent=codex")
  assert.strictEqual(document.querySelector("#device-code")?.getAttribute("aria-invalid"), "true")
  typeCode("next-8842")
  await unknown.lands("/signin?user_code=NEXT8842")
  await unknown.close()

  for (const query of ["code=bad", "user_code=HBRK4471&code=HBRK4471"]) {
    const rejected = open(`/signin?${query}&back=%2Ftidewater%2Fagents`)
    await rejected.shows("That code is wrong or expired. Run the command again.")
    assert.strictEqual(document.querySelector<HTMLInputElement>("#device-code")?.value, "")
    assert.notInclude(rejected.text(), "wants to")
    typeCode("next-8842")
    await rejected.lands("/signin?user_code=NEXT8842&back=%2Ftidewater%2Fagents")
    await rejected.close()
  }

  const origin = window.location.origin
  for (const back of [`${origin}//evil.example`, "//evil.example/x", `${origin}/\\evil.example`, "/\\evil.example", "https://evil.example/x"]) {
    const page = open(`/signin?device=1&back=${encodeURIComponent(back)}`)
    await page.shows("Enter the code")
    typeCode("hbrk-4471")
    await page.lands("/signin?user_code=HBRK4471")
    await page.close()
  }
  for (const [back, kept] of [[`${origin}/tidewater/agents?x=1`, "/tidewater/agents?x=1"], ["/tidewater/harbor/chat", "/tidewater/harbor/chat"]] as const) {
    const page = open(`/signin?device=1&back=${encodeURIComponent(back)}`)
    await page.shows("Enter the code")
    typeCode("HBRK-4471")
    await page.lands(`/signin?${new URLSearchParams({ user_code: "HBRK4471", back: kept })}`)
    await page.close()
  }
}, journey)

it(`Work as a team: every page of the site's own opens under its own title, and no org takes the address of one of the site's own pages (spec/identity/index.md, "Story: Work as a team")`, async () => {
  const own = (Object.keys(routes) as Pattern[]).filter((pattern) => !pattern.startsWith("/:") && pattern !== "/")
  for (const pattern of own) {
    for (const [value] of orgPlaces) {
      const page = open(href(pattern, { link: value, ask: value, section: value }))
      await vi.waitFor(() => assert.strictEqual(document.title, `${routes[pattern].title} · slop.tech`, pattern))
      await page.close()
    }
  }
  for (const slug of reservedSlugs) {
    for (const path of [`/${slug}`, ...orgPlaces.map(([place]) => `/${slug}/${place}`), `/${slug}/harbor`, `/${slug}/harbor/chat`, `/${slug}/harbor/settings/code`]) {
      const page = open(path)
      await act(async () => await Promise.resolve())
      assert.isTrue(here() === path || !here().startsWith(`/${slug}/`), `${path} became ${here()}`)
      await page.close()
    }
  }
  for (const path of ["/showcase/missing.jpg", "/tidewater/setup.php", "/tidewater/v1.0-beta"]) {
    const file = open(path)
    await file.shows("Not found")
    assert.strictEqual(here(), path)
    await file.close()
  }
  const project = open("/tidewater/harbor")
  await project.lands("/tidewater/harbor/chat")
}, journey)

it(`Follow a link both ways: an old story link opens the project's PRD, keeping the address's query and the story it names (spec/prd/index.md, "Story: Follow a link both ways")`, async () => {
  const story = open("/tidewater/harbor?x=1#specs/s2")
  await story.lands("/tidewater/harbor/prd?x=1#specs/s2")
  await story.close()

  const bare = open("/tidewater/harbor/chat#specs")
  await bare.lands("/tidewater/harbor/prd")
}, journey)

it(`Share a prototype with a client: an old review link opens the review it names on this site, and a link of dot segments names no review (spec/review/index.md, "Story: Share a prototype with a client")`, async () => {
  for (const hash of ["#review/%2E%2E", "#review/..", "#review/.", "#review/%2e"]) {
    const page = open(`/tidewater/harbor/chat${hash}`)
    await act(async () => await Promise.resolve())
    assert.strictEqual(here(), `/tidewater/harbor/chat${hash}`)
    await page.close()
  }
  const page = open("/tidewater/harbor/chat#review/%2F%2Fevil.com")
  await page.lands("/r/%2F%2Fevil.com")
  await vi.waitFor(() => assert.isNotNull(document.querySelector('[aria-label="Review"]')))
}, journey)

it(`Talk to one chat per project: a project's address and an old thread link open that chat on this site, as the ids they name, and a link of dot segments stays in its project (spec/chat/index.md, "Story: Talk to one chat per project")`, async () => {
  for (const path of ["//evil.example/x", "//evil.example//x/", "///evil.example/x?y=1"]) {
    const page = open(`${window.location.origin}${path}`)
    await vi.waitFor(() => assert.match(window.location.pathname, /^\/evil\.example\/x\/chat$/))
    assert.strictEqual(new URL(window.location.href).origin, window.location.origin)
    await page.close()
  }

  const spaced = open("/tidewater/har%20bor?x=1")
  await spaced.lands("/tidewater/har%20bor/chat?x=1")
  await spaced.close()

  for (const hash of ["#chat/../../x", "#chat/%2E%2E/%2E%2E/x", "#settings/.."]) {
    const page = open(`/tidewater/harbor/chat${hash}`)
    await act(async () => await Promise.resolve())
    assert.strictEqual(here(), `/tidewater/harbor/chat${hash}`)
    await page.close()
  }

  const thread = open("/tidewater/harbor/prd#chat/t%2F4%20b")
  await thread.lands("/tidewater/harbor/chat/t%2F4%20b")
}, journey)

it(`Try it on a device I don't own: an old device-run link opens that device's session on Ship, and any other name, inherited object names too, opens the web target (spec/builds/index.md, "Story: Try it on a device I don't own")`, async () => {
  const expected = [["ios", "ios"], ["desktop", "macos"], ["__proto__", "web"], ["constructor", "web"], ["toString", "web"], ["hasOwnProperty", "web"]] as const
  for (const [device, target] of expected) {
    const page = open(`/tidewater/harbor#runs?device=${device}`)
    await page.lands(`/tidewater/harbor/ship/${target}?session=${device}`)
    await page.close()
  }
}, journey)

it(`Know what everything costs: pricing switches workspace tiers and cadence while separating point usage from cash payments (spec/billing/index.md, "Story: Know what everything costs"; spec/billing/index.md, "Story: Try before paying")`, async () => {
  const pub = open("/pricing")
  await pub.shows("Business")
  assert.notMatch(pub.text(), /\bpoints?\b|How points and subscriptions work/i)
  assert.isNull(document.querySelector('details, summary, select, [aria-label="Estimate"]'))
  const choose = (name: string, value: string) => {
    const label = [...document.querySelectorAll("label")].find((node) => node.textContent?.trim().startsWith(name))
    const select = label?.querySelector("select") ?? assert.fail(`no selector for ${name}`)
    act(() => {
      select.value = value
      select.dispatchEvent(new Event("change", { bubbles: true }))
    })
  }
  const cadence = (annual: boolean) => {
    const button = [...document.querySelectorAll<HTMLButtonElement>('[aria-label="Billing cadence"] button')].find((node) => node.textContent?.startsWith(annual ? "Annual" : "Monthly")) ?? assert.fail("no cadence control")
    act(() => button.click())
  }
  for (const annual of [false, true]) {
    cadence(annual)
    for (const plan of ["Pro", "Business"] as const) {
      const tier = plan === "Pro" ? 100 : 200
      const price = plan === "Pro" ? (annual ? "$250" : "$25") : (annual ? "$1,000" : "$100")
      const card = document.querySelector(`[aria-label="${plan} plan"]`) ?? assert.fail("missing plan")
      assert.strictEqual(card.querySelector("output")?.textContent, price)
      assert.strictEqual(card.querySelector("a")?.getAttribute("href"), `/start?plan=${plan}&points=${tier}&cadence=${annual ? "year" : "month"}`)
    }
  }
  const estimate = document.querySelector<HTMLAnchorElement>('a[href="/pricing/usage?cadence=year"]') ?? assert.fail("missing usage estimator")
  act(() => estimate.click())
  await pub.lands("/pricing/usage?cadence=year")
  await pub.shows("Annual plan")
  assert.notMatch(pub.text(), /\bpoints?\b/i)
  const payment = () => document.querySelector('output[aria-label="Workspace payment"]')?.textContent
  assert.strictEqual(payment(), "$250.00")
  assert.isNotNull(document.querySelector('a[href="/pricing?cadence=year"]'))
  cadence(false)
  await pub.lands("/pricing/usage")
  assert.strictEqual(payment(), "$25.00")
  const total = () => document.querySelector('output[aria-label="Monthly total"]')?.textContent
  const example = (name: string) => {
    const button = [...document.querySelectorAll<HTMLButtonElement>('[aria-label="Examples"] button')].find((b) => b.textContent?.startsWith(name))
    if (!button) assert.fail(`no pricing example for ${name}`)
    act(() => button.click())
  }
  const expand = (name: string) => {
    const control = [...document.querySelectorAll("summary")].find((node) => node.textContent?.includes(name))
    if (!control) assert.fail(`no pricing disclosure for ${name}`)
    act(() => control.click())
  }
  assert.strictEqual(total(), "$5.87")
  assert.strictEqual(document.querySelector('output[aria-label="Beyond included usage"]')?.textContent, "$0.00")
  example("Busy app")
  assert.strictEqual(total(), "$262.47")
  assert.strictEqual(document.querySelector('output[aria-label="Beyond included usage"]')?.textContent, "$232.47")
  example("First version")
  assert.strictEqual(total(), "$4.70")
  const receipt = document.querySelector('[aria-label="Receipt"]') ?? assert.fail("missing estimate")
  assert.include(receipt.textContent ?? "", "$0.35")
  expand("Every line")
  assert.include(receipt.textContent ?? "", "$0.37")
  expand("Adjust")
  const adjust = (name: string, value: string) => {
    const label = [...document.querySelectorAll('[aria-label="Estimate"] label')].find((l) => l.textContent?.startsWith(name))
    const input = label?.querySelector("input") ?? assert.fail(`no control for ${name}`)
    act(() => {
      Reflect.set(HTMLInputElement.prototype, "value", value, input)
      input.dispatchEvent(new Event("input", { bubbles: true }))
    })
  }
  assert.notInclude(receipt.textContent ?? "", "Apple builds")
  adjust("Apple build minutes", "20")
  assert.strictEqual(total(), "$7.58")
  assert.include(receipt.textContent ?? "", "Apple builds")
  adjust("GB of cache", "1")
  assert.strictEqual(total(), "$7.47")
  adjust("GB of cache", "20")
  assert.strictEqual(total(), "$7.99")
  adjust("GB of cache", "5")
  adjust("Visits", "1")
  adjust("GB of database", "1")
  adjust("GB of files", "10")
  adjust("Custom domains", "1")
  assert.strictEqual(total(), "$13.45")
  choose("Monthly plan", "400")
  assert.strictEqual(total(), "$13.45")
  assert.strictEqual(receipt.querySelector('output[aria-label="Included usage applied"]')?.textContent, "−$13.45")
  example("Busy app")
  assert.strictEqual(payment(), "$100.00")
  assert.strictEqual(receipt.querySelector('output[aria-label="Included usage applied"]')?.textContent, "−$120.00")
  assert.strictEqual(total(), "$262.47")
  cadence(true)
  assert.strictEqual(payment(), "$1,000.00")
  assert.strictEqual(receipt.querySelector('output[aria-label="Included usage applied"]')?.textContent, "−$120.00")
  choose("Estimate for", "Business")
  assert.strictEqual(payment(), "$1,000.00")
  assert.isNull(document.querySelector('[aria-label="Estimate"] option[value="100"]'))
  choose("Annual plan", "400")
  assert.strictEqual(payment(), "$2,000.00")
  assert.strictEqual(total(), "$262.47")
  for (const annual of [false, true]) {
    cadence(annual)
    for (const plan of ["Pro", "Business"] as const) {
      choose("Estimate for", plan)
      for (const tier of workspaceTiers) {
        if (plan === "Business" && tier === 100) {
          assert.strictEqual(offerPrice({ plan, cadence: annual ? "year" : "month", points: tier }), annual ? 50000 : 5000)
          continue
        }
        choose(annual ? "Annual plan" : "Monthly plan", String(tier))
        const price = offerPrice({ plan, cadence: annual ? "year" : "month", points: tier }) / 100
        assert.strictEqual(payment(), price.toLocaleString("en-US", { style: "currency", currency: "USD" }))
        assert.strictEqual(total(), "$262.47")
      }
    }
  }
  choose("Estimate for", "Pro")
  cadence(false)
  choose("Monthly plan", "100")
  assert.strictEqual(receipt.querySelector('output[aria-label="Beyond included usage"]')?.textContent, "$232.47")
  expand("Full price list")
  const rates = [...document.querySelectorAll("tbody tr")].map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent))
  assert.deepStrictEqual(rates.filter(([name]) => name?.includes("vCPU and") || name?.startsWith("Browser test")).map((row) => row.slice(1)), [
    ["$0.03600", "$0.07000"], ["$0.07200", "$0.13000"], ["$0.01800", "$0.04000"],
  ])
  choose("Estimate for", "Business")
  choose("Monthly plan", "400")
  cadence(true)
  example("Busy app")
  const join = document.querySelector<HTMLAnchorElement>('a[href*="plan=Business"]') ?? assert.fail("no Business join link")
  act(() => join.click())
  await pub.lands("/start?plan=Business&points=400&cadence=year")
  await pub.shows("Continue with Business")
  await pub.shows("$2,000 / year")
  assert.notMatch(pub.text(), /\bpoints?\b|Free includes|Start free/i)
  act(() => window.history.back())
  await pub.lands("/pricing/usage?cadence=year")
  await pub.shows("Usage estimator")
  assert.strictEqual(total(), "$262.47")
  assert.strictEqual(payment(), "$2,000.00")
  assert.isNotNull(document.querySelector('a[href="/start?plan=Business&points=400&cadence=year"]'))
  await pub.close()

  const trial = open("/pricing")
  await trial.shows("Start free")
  const free = document.querySelector<HTMLAnchorElement>('a[href="/signin?mode=join"]') ?? assert.fail("no trial link")
  act(() => free.click())
  await trial.lands("/signin?mode=join")
  await trial.shows("Free includes 10 prompts and 2 hours of machine builds.")
  await trial.shows("$5 of extra usage. The trial ends after 30 days or when that runs out.")
  assert.notMatch(trial.text(), /\bpoints?\b/i)
  await trial.close()
}, journey)
