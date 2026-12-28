// spec/chat/index.md, "Story: Attach files to a prompt or message"
import { it } from "@effect/vitest"
import { attachmentContract, attachmentJourneys } from "./attachment-journeys.tsx"

it(`Attachment helper matches @vc/chat contract limits, classifies all 5 kinds, rejects unsupported/oversized batches, and persists draft safely (spec/chat/index.md, "Story: Attach files to a prompt or message")`, attachmentContract, 30_000)
attachmentJourneys()
