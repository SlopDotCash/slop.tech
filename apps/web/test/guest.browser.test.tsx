// spec/projects/index.md, "Story: Start a project from a prompt"
import { assert, it } from "@effect/vitest"
import { Layer, ManagedRuntime } from "effect"
import { createRoot } from "react-dom/client"
import { vi } from "vitest"
import { page } from "vitest/browser"
import Guest from "../src/screens/guest/Guest.tsx"

it('Inspect an isolated example (spec/projects/index.md, "Story: Start a project from a prompt")', async () => {
  const host = document.createElement("div")
  document.body.append(host)
  const root = createRoot(host)
  const runtime = ManagedRuntime.make(Layer.empty)
  const before = location.href
  const visit = async (hash: string, scope = "") => {
    const link = await vi.waitFor(
      () => {
        const target = host.querySelector<HTMLAnchorElement>(scope + 'a[href="' + hash + '"]')
        assert.ok(target)
        return target
      },
      { timeout: 8000 },
    )
    link.click()
    await vi.waitFor(() => {
      assert.equal(location.hash, hash)
      assert.ok(host.querySelector('nav a[aria-current="page"][href="' + hash + '"]'))
    })
  }
  const search = async (term: string, story: string) => {
    await visit("#chat")
    await page.getByRole("textbox", { name: "Search project stories" }).fill(term)
    await page.getByRole("button", { name: "Search stories" }).click()
    await visit(story)
  }
  try {
    for (const [project, term, story] of [
      ["operator", "ci", "#plan/file/spec%2Fapp%2Fmaintainer%2Fci.md/7"],
      ["cash", "ID", "#plan/file/spec%2Fcontracts%2FsolanaEscrow.md/129"],
      ["feed", "AI", "#plan/file/spec%2Fapp%2Findex.md/256"],
    ] as const) {
      root.render(<Guest key={project} project={project} runtime={runtime} />)
      if (project === "cash") {
        await vi.waitFor(() => assert.equal(host.querySelector<HTMLSelectElement>('select[aria-label="Project"]')?.value, project), { timeout: 8000 })
        assert.isNull(host.querySelector("iframe"))
        await visit("#design", "nav ")
      }
      await vi.waitFor(
        () => {
          assert.equal(host.querySelector<HTMLSelectElement>('select[aria-label="Project"]')?.value, project)
          const frame = host.querySelector("iframe")
          assert.ok(frame?.contentWindow)
          assert.throws(() => frame.contentWindow?.localStorage)
        },
        { timeout: 8000 },
      )
      for (const tab of ["#chat", "#plan", "#build", "#publish", "#design"]) await visit(tab)
      if (project === "operator") {
        await page.getByRole("combobox", { name: "Start screen" }).selectOptions("5")
        await page.getByRole("link", { name: "Website plan" }).click()
        await visit("#design/app/5", "article ")
        await search("PR", "#plan/file/spec%2Fapp%2Fmaintainer%2Fpr.md/9")
      }
      await search(term, story)
      await visit(project === "operator" ? "#chat" : "#design", "nav ")
    }
    await visit("#design/components")
    const disconnected = "#design/components/ui-agent-connect-card/ui-agent-connect-card--disconnected"
    await visit(disconnected)
    await vi.waitFor(() => assert.ok(host.querySelector('a[aria-current="page"][href="' + disconnected + '"]')))
    await visit("#plan/file/spec%2Fauth%2FagentGrant.md/1")
    await visit(disconnected, "article ")
    await vi.waitFor(
      () => {
        const frames = host.querySelectorAll("iframe")
        assert.equal(frames.length, 2)
        assert.ok(frames[1].contentWindow)
        assert.throws(() => frames[1].contentWindow?.localStorage)
      },
      { timeout: 8000 },
    )
  } finally {
    root.unmount()
    await runtime.dispose()
    host.remove()
    history.replaceState(history.state, "", before)
  }
}, 30000)
