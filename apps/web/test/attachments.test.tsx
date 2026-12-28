// spec/chat/index.md, "Story: Attach files to a prompt or message"
// @vitest-environment happy-dom
import { it } from "@effect/vitest"
import { attachmentContract, attachmentJourneys } from "./attachment-journeys.tsx"
import { webRequest } from "./web-contract.ts"

it(`Attachment helper matches @vc/chat contract limits, classifies all 5 kinds, rejects unsupported/oversized batches, and persists draft safely (spec/chat/index.md, "Story: Attach files to a prompt or message")`, attachmentContract, 30_000)
attachmentJourneys(webRequest)
