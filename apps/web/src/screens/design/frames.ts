// spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client"
import type { ReviewComment } from "@vc/kit"
import { Schema } from "effect"

export const VersionSchema = Schema.Struct({
  n: Schema.Number,
  minutesAgo: Schema.Number,
  url: Schema.String,
})

export type CommentRow = typeof ReviewComment.Type
export type VersionRow = Schema.Schema.Type<typeof VersionSchema>

const snapshotAddress = /^https:\/\/(tenant(?:-stage)?\.slop\.tech)\/_slop\/review\/[a-f0-9]{64}\/[a-f0-9]{40}\/$/

export function isPrototypeVersion(version: VersionRow): boolean {
  const match = snapshotAddress.exec(version.url)
  if (!match || !Number.isSafeInteger(version.n) || version.n < 1) return false
  const site = globalThis.location.hostname
  return (site !== "slop.tech" || match[1] === "tenant.slop.tech") &&
    (site !== "staging.slop.tech" || match[1] === "tenant-stage.slop.tech")
}

export const commentVariant = { open: "warning", sent: "info", resolved: "success" } as const

export const threadOf = (value: unknown): string | undefined =>
  typeof value === "object" && value !== null && "thread" in value && typeof value.thread === "string" ? value.thread : undefined
