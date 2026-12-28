import { assert, it } from "@effect/vitest"
import { act } from "react"
import { page, userEvent } from "vitest/browser"
import "../src/main.css"
import { appJourney } from "./attachment-journeys.tsx"
import { waitForUi } from "./wait-for-ui.ts"

const { mountApp } = appJourney()

async function press(keys: string) {
  await act(async () => { await userEvent.keyboard(keys) })
}

async function focusControl(name: string, role: "button" | "link" = "button") {
  const element = await waitForUi(() => page.getByRole(role, { name, exact: true }).element())
  assert.ok(element instanceof HTMLElement)
  element.focus()
  assert.strictEqual(document.activeElement, element)
  return element
}

it(`Offers one keyboard file picker on Home, Start, Projects and Chat (spec/chat/index.md, "Story: Attach files to a prompt or message")`, async () => {
  for (const path of ["/", "/start?step=project", "/tidewater", "/tidewater/harbor/chat/t1"]) {
    const app = mountApp(path, { signedIn: path !== "/" })
    await app.shows("Add files")
    if (path === "/") {
      await focusControl("Sign in", "link")
      await press("{Tab}")
      assert.strictEqual(document.activeElement, page.getByRole("textbox", { name: "What do you want to build?" }).element())
    }
    assert.lengthOf(page.getByRole("button", { name: "Add files", exact: true }).elements(), 1)
    const button = await focusControl("Add files")
    assert.strictEqual(button.dataset.story, 'spec/chat/index.md, "Story: Attach files to a prompt or message"')
    assert.strictEqual(button.dataset.quint, "attachFile")
    const input = document.querySelector<HTMLInputElement>('input[type="file"]') ?? assert.fail("Missing file picker")
    assert.isTrue(input.hidden)
    let opened = false
    input.addEventListener("click", (event) => {
      event.preventDefault()
      opened = true
    }, { once: true })
    await press("{Enter}")
    assert.isTrue(opened)
    assert.strictEqual(document.activeElement, button)
    await app.close()
  }
})

it(`Drawer and project menu focus (spec/projects/index.md, "Story: Start a project from a prompt"; spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me")`, async () => {
  const app = mountApp("/tidewater/harbor/chat/t1")
  await app.shows("Class passes checkout")
  const dismiss = async (name: string, title = name) => {
    const opener = await focusControl(name)
    await press("{Enter}")
    const dialog = page.getByRole("dialog", { name: title, exact: true })
    await waitForUi(() => assert.isTrue(dialog.element().contains(document.activeElement)))
    if (name === title) {
      const form = dialog.element().querySelector("form") ?? assert.fail("Missing project form")
      assert.strictEqual(form.dataset.story, 'spec/projects/index.md, "Story: Start a project from a prompt"')
      assert.strictEqual(form.dataset.quint, "create")
      assert.strictEqual(document.activeElement, form.querySelector("input"))
    }
    await press("{Escape}")
    await waitForUi(() => assert.strictEqual(document.activeElement, opener))
    assert.lengthOf(dialog.elements(), 0)
  }
  await dismiss("1 running", "Running")
  await dismiss("0 waiting on you", "Waiting on you")
  const trigger = await focusControl("Harbor Booking, project menu")
  for (const [key, item] of [
    ["Enter", "Workspace"], ["ArrowDown", "Project Settings"], ["ArrowDown", "Version History"],
    ["ArrowDown", "Workspace"], ["ArrowUp", "Version History"], ["Home", "Workspace"], ["End", "Version History"],
  ]) {
    await press(`{${key}}`)
    await waitForUi(() => assert.strictEqual(document.activeElement, page.getByRole("menuitem", { name: item }).element()))
  }
  await press("{Escape}")
  assert.strictEqual(document.activeElement, trigger)
  await press("{ArrowUp}")
  assert.strictEqual(document.activeElement, page.getByRole("menuitem", { name: "Version History" }).element())
  await press("{Tab}")
  assert.lengthOf(page.getByRole("menu", { name: "Harbor Booking, project menu" }).elements(), 0)
  assert.notStrictEqual(document.activeElement, document.body)
  assert.notStrictEqual(document.activeElement, trigger)
  await focusControl("Harbor Booking, project menu")
  await press("{ArrowDown}{Enter}")
  await app.shows("Import from GitHub")
  await dismiss("Start with a name")
  await press("{Tab}")
  assert.strictEqual(document.activeElement, page.getByRole("button", { name: "Import from GitHub" }).element())
  await dismiss("Import from GitHub")
  const settings = await focusControl("Settings for Harbor Booking", "link")
  const card = document.querySelector('[aria-label="Project list"] > div') ?? assert.fail("Missing project card")
  card.scrollIntoView({ block: "center" })
  const bounds = card.getBoundingClientRect()
  const link = card.querySelector("h3 a") ?? assert.fail("Missing project link")
  assert.strictEqual(document.elementFromPoint(bounds.left + 8, bounds.top + bounds.height / 2), link)
  const target = settings.getBoundingClientRect()
  assert.strictEqual(document.elementFromPoint(target.left + target.width / 2, target.top + target.height / 2), settings)
  await press("{Shift>}{Tab}{/Shift}")
  assert.strictEqual(document.activeElement, link)
  await press("{Tab}")
  assert.strictEqual(document.activeElement, settings)
  assert.isFalse(app.server.toolCalls.some(({ tool }) => tool === "projects_create"))
  await app.close()
})
