// spec/chat/index.md, "Story: Talk to one chat per project"; spec/hosting/index.md, "Story: Preview every change"
import { assert, it } from "@effect/vitest"
import { ids, threadNumberOf } from "@vc/kit"
import { act } from "react"
import { page, userEvent } from "vitest/browser"
import "../src/main.css"
import { appJourney } from "./attachment-journeys.tsx"
import { waitForUi } from "./wait-for-ui.ts"

await import("../src/Workspace.tsx")

const { orgId, mountApp } = appJourney()

function visible(element: Element) {
  const box = element.getBoundingClientRect()
  assert.isAbove(box.height, 0)
  assert.isAtLeast(box.top, 0)
  assert.isAtMost(box.bottom, window.innerHeight)
  assert.isTrue(element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)))
  return box
}

it('Read a long conversation beside the preview (spec/chat/index.md, "Story: Talk to one chat per project")', async () => {
  await page.viewport(1440, 800)
  const policy = document.createElement("meta")
  policy.httpEquiv = "Content-Security-Policy"
  policy.content = "frame-src 'none'"
  document.head.append(policy)
  const projectId = ids.make("ProjectId")
  const threadId = ids.make("ThreadId")
  const project = `project:${orgId}/${projectId}`
  const sha = "a".repeat(40)
  const runKey = `refs/heads/thread/${threadId}:${sha}`
  const previewUrl = `https://tenant-stage.slop.tech/_slop/preview/${"f".repeat(64)}/${sha}/`
  const stages = ["Restore", "Generate", "Model", "Simulate", "Replay", "Types", "Proofs", "Tests", "Exploration", "Preview"]
  const first = "Design the booking form."
  const last = "The booking form is ready."
  const open = (state: "Live" | "Lapsed", automatic = false, followUp?: string) => mountApp(`/${orgId}/${projectId}/design?view=edit&thread=${threadId}`, { projectId, frames: {
    [`thread:${orgId}/${projectId}/${threadId}/chat/${threadId}`]: { state: { threads: [{
      id: threadId, title: "Booking form", state: "review", checksPassed: true,
      buildState: { phase: "ready", currentStep: "Ready", steps: [], sha, runKey },
      messages: [
        { id: "first", from: "user", text: first },
        { id: "failure", from: "agent", kind: "error", text: "The provider was unavailable." },
        { id: "again", from: "user", text: "Try again and include all available dates. ".repeat(80) },
        { id: "preparing", from: "system", kind: "progress", text: "Setting up your workspace." },
        ...(automatic ? [
          { id: "dates", from: "system", kind: "progress", failedCheck: true, text: "Some dates were missing." },
          { id: "updated", from: "agent", kind: "summary", text: "I updated the calendar." },
          { id: "auto", from: "system", kind: "progress", failedCheck: true, text: "The time selector did not open." },
        ] : [{ id: "preview-failed", from: "system", kind: "error", text: "The build could not save the preview." }]),
        { id: "last", from: "agent", kind: "summary", text: last },
        ...(followUp ? [
          { id: "final-check", from: "system", kind: "progress", failedCheck: true, text: "Duration was missing after saving." },
          { id: "exhausted", from: "agent", kind: "error", text: "Automatic repair stopped after three attempts." },
          { id: "duration", from: "user", text: "Show the duration." },
          { id: "duration-reply", from: "agent", kind: "summary", text: followUp },
        ] : []),
      ],
    }] } },
    [`${project}/review/review`]: { state: { version: 1, approvals: 0, changes: 0, share: { on: false, link: "", opens: 0 }, comments: [] } },
    [`${project}/checks/${runKey}`]: {
      state: { trigger: "Push", position: stages.length, result: "Passed" },
      rows: [{ kind: "checks_detail", runKey, thread: threadId, sha, stages: stages.map((name) => ({ name, status: "ok" })) }],
    },
    [`${project}/hosting/`]: { state: { pushed: 1 }, rows: [{
      kind: "hosting_detail", previews: [{ thread: threadNumberOf(threadId), threadId, sha, state, previewUrl }],
    }] },
  } })
  const app = open("Live")
  await app.shows("Versions and client comments")
  await app.shows("Open preview")
  await app.shows(last)
  await app.shows("Checks passed. Preview ready.")
  await act(async () => { await document.fonts.ready })
  const history = page.getByRole("region", { name: "Conversation history" }).element()
  const composer = page.getByRole("textbox", { name: "Message coordinator" }).element().closest("form") ?? assert.fail("Missing composer")
  const preview = document.querySelector('iframe[title="Live preview"]') ?? assert.fail("Missing preview")
  const latest = page.getByText(last, { exact: true }).element()
  const earliest = page.getByText(first, { exact: true }).element()
  const input = visible(composer)
  const canvas = preview.getBoundingClientRect()
  const transcript = history.getBoundingClientRect()
  assert.isAbove(history.scrollHeight, history.clientHeight)
  assert.isAbove(canvas.height, 0)
  assert.isAbove(canvas.width, 0)
  assert.isAtMost(canvas.right, transcript.left)
  assert.isAtMost(transcript.bottom, input.top)
  assert.isAtMost(visible(latest).bottom, transcript.bottom)
  const recovered = page.getByText("Checks passed. Preview ready.", { exact: true }).element()
  assert.isAtMost(visible(recovered).bottom, transcript.bottom)
  const earlier = page.getByText("Earlier attempt failed", { exact: true }).elements()
  assert.lengthOf(earlier, 2)
  const [initialError, retryError] = earlier
  assert.ok(initialError && retryError)
  visible(retryError)
  assert.include(retryError.parentElement?.textContent ?? "", "The build could not save the preview.")
  assert.isBelow(earliest.getBoundingClientRect().bottom, transcript.top)
  earliest.scrollIntoView({ block: "nearest" })
  await waitForUi(() => {
    visible(earliest)
    visible(initialError)
    assert.equal(visible(composer).top, input.top)
    assert.equal(preview.getBoundingClientRect().top, canvas.top)
  })

  const mark = page.getByRole("button", { name: "Mark a spot" })
  await act(async () => { await mark.click() })
  const picker = page.getByRole("button", { name: "Place a mark on the preview" })
  assert.strictEqual(document.activeElement, picker.element())
  await act(async () => { await userEvent.keyboard("{ArrowDown}{Escape}") })
  assert.strictEqual(document.activeElement, mark.element())
  assert.lengthOf(page.getByRole("img", { name: "Marked spot" }).elements(), 0)
  await act(async () => { await mark.click() })
  await act(async () => { await userEvent.keyboard("{ArrowRight}{Shift>}{ArrowUp}{/Shift}") })
  assert.include(picker.element().textContent ?? "", "55% from the left, 49% from the top")
  await act(async () => { await userEvent.keyboard("{Enter}") })
  await app.shows("55% from the left, 49% from the top")
  assert.lengthOf(picker.elements(), 0)
  assert.lengthOf(page.getByRole("img", { name: "Marked spot" }).elements(), 1)
  await act(async () => { await page.getByRole("button", { name: "Remove mark" }).click() })

  await act(() => page.viewport(390, 800))
  await waitForUi(() => assert.isAtMost(preview.getBoundingClientRect().bottom, history.getBoundingClientRect().top))
  latest.scrollIntoView({ block: "nearest" })
  composer.scrollIntoView({ block: "nearest" })
  await waitForUi(() => {
    assert.isAtMost(visible(latest).bottom, visible(composer).top)
    assert.isAtMost(document.documentElement.scrollWidth, window.innerWidth)
  })
  await app.close()
  const expired = open("Lapsed")
  await expired.shows("This preview has expired.")
  assert.lengthOf(page.getByText("Earlier attempt failed", { exact: true }).elements(), 2)
  assert.notInclude(expired.text(), "Checks passed. Preview ready.")
  assert.notInclude(expired.text(), "Open preview")
  await expired.close()
  const auto = open("Live", true)
  await auto.shows("Checks passed. Preview ready.")
  const earlierChecks = page.getByText("Earlier failed checks", { exact: true })
  const attempts = earlierChecks.element().closest("details")
  assert.ok(attempts)
  assert.isFalse(attempts.open)
  await act(async () => { await earlierChecks.click() })
  assert.isTrue(attempts.open)
  assert.include(attempts.textContent, "The time selector did not open.")
  assert.notInclude(attempts.textContent, "Setting up your workspace.")
  await auto.close()
  const nextReply = "The duration is visible."
  const later = open("Live", true, nextReply)
  await later.shows("Open preview")
  await later.shows(nextReply)
  const retained = earlierChecks.element().closest("details")
  assert.ok(retained)
  assert.isFalse(retained.open)
  assert.include(retained.parentElement?.textContent ?? "", last)
  assert.deepStrictEqual(Array.from(retained.querySelectorAll("p"), (p) => p.textContent), [
    "Some dates were missing.",
    "The time selector did not open.",
    "Duration was missing after saving.",
  ])
  await later.shows("Automatic repair stopped after three attempts.")
  assert.notInclude(later.text(), "Checks passed. Preview ready.")
  await later.close()
  const lapsed = open("Lapsed", true)
  await lapsed.shows("This preview has expired.")
  await lapsed.shows("Earlier failed checks")
  assert.notInclude(lapsed.text(), "Checks passed. Preview ready.")
})
