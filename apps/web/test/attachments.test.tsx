// spec/chat/index.md, "Story: Attach files to a prompt or message"
// @vitest-environment happy-dom
import { attachmentJourneys } from "./attachment-journeys.tsx"
import { webRequest } from "./web-contract.ts"

attachmentJourneys(webRequest)
