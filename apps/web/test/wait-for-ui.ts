// spec/chat/index.md, "Story: Attach files to a prompt or message"
import { Effect } from "effect"
import { act } from "react"

export async function waitForUi<T>(read: () => T, { timeout = 1000 } = {}) {
  const deadline = performance.now() + timeout
  await act(() => Promise.resolve())
  for (;;) {
    try {
      return read()
    } catch (error) {
      const remaining = deadline - performance.now()
      if (remaining <= 0) throw error
      await act(() => Effect.runPromise(Effect.sleep(Math.min(50, remaining))))
      if (performance.now() >= deadline) throw error
    }
  }
}
