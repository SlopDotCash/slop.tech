// spec/projects/index.md, "Story: Start a project from a prompt"
import { assert, it } from "@effect/vitest"
import { Suspense } from "react"
import { createRoot } from "react-dom/client"
import { vi } from "vitest"
import Guest from "../src/screens/guest/Guest.tsx"

it('Inspect an isolated example (spec/projects/index.md, "Story: Start a project from a prompt")', async () => {
  const host = document.createElement("div")
  document.body.append(host)
  const root = createRoot(host)
  const before = location.href
  const visit = async (hash: string) => {
    const link = await vi.waitFor(
      () => {
        const target = host.querySelector<HTMLAnchorElement>('a[href="' + hash + '"]')
        assert.ok(target)
        return target
      },
      { timeout: 8000 },
    )
    link.click()
    await vi.waitFor(() => assert.equal(location.hash, hash))
  }
  try {
    for (const project of ["operator", "cash", "feed"] as const) {
      root.render(
        <Suspense fallback={null}>
          <Guest key={project} project={project} />
        </Suspense>,
      )
      await vi.waitFor(
        () => {
          assert.equal(host.querySelector<HTMLSelectElement>('select[aria-label="Project"]')?.value, project)
          const frame = host.querySelector("iframe")
          assert.ok(frame?.contentWindow)
          assert.throws(() => frame.contentWindow?.localStorage)
        },
        { timeout: 8000 },
      )
      for (const tab of ["#chat", "#plan", "#build", "#publish", "#design"]) {
        await visit(tab)
        await vi.waitFor(() => assert.ok(host.querySelector('nav a[aria-current="page"][href="' + tab + '"]')))
      }
    }
    await visit("#design/components")
    const disconnected = "#design/components/ui-agent-connect-card/ui-agent-connect-card--disconnected"
    await visit(disconnected)
    await vi.waitFor(() => assert.ok(host.querySelector('a[aria-current="page"][href="' + disconnected + '"]')))
    await visit("#plan/file/spec%2Fauth%2FagentGrant.md/1")
    const back = await vi.waitFor(
      () => {
        const target = host.querySelector<HTMLAnchorElement>('article a[href="' + disconnected + '"]')
        assert.ok(target)
        return target
      },
      { timeout: 8000 },
    )
    back.click()
    await vi.waitFor(() => assert.equal(location.hash, disconnected))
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
    host.remove()
    history.replaceState(history.state, "", before)
  }
}, 30000)
