// spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"; spec/projects/index.md, "Story: Start a project from a prompt"
import { assert, it } from "@effect/vitest"
import { createRoot } from "react-dom/client"
import { vi } from "vitest"
import { DocumentText } from "../src/DocumentText.tsx"

it("Preserves Markdown list numbering, including zero-based nested lists", async () => {
  const host = document.createElement("div")
  document.body.append(host)
  const root = createRoot(host)

  try {
    root.render(<DocumentText body={`0. First

   0. Nested first
   1. Nested second
1. Second

Separate list:

4. Fourth
5. Fifth

- Bullet
- Another bullet`} />)

    await vi.waitFor(() => assert.ok(host.firstElementChild))
    const [zero, nonzero] = host.querySelectorAll<HTMLOListElement>(":scope > div > ol")
    const nested = zero?.querySelector<HTMLOListElement>(":scope > li:first-child > ol")
    const unordered = host.querySelector(":scope > div > ul")
    assert.ok(zero && nested && nonzero && unordered)
    assert.deepEqual([zero.start, nested.start, nonzero.start], [0, 0, 4])
    for (const list of [zero, nested, nonzero]) {
      assert.lengthOf(list.children, 2)
      assert.equal(getComputedStyle(list).listStyleType, "decimal")
    }
    assert.deepEqual(Array.from(unordered.children, (item) => item.textContent), ["Bullet", "Another bullet"])
    assert.equal(getComputedStyle(unordered).listStyleType, "disc")
  } finally {
    root.unmount()
    host.remove()
  }
})
