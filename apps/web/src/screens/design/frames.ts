// spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client"
import { Schema } from "effect"

export const ReplySchema = Schema.Struct({ n: Schema.Int, by: Schema.String, text: Schema.String })

export const CommentSchema = Schema.Struct({
  n: Schema.Number,
  v: Schema.Number,
  x: Schema.Number,
  y: Schema.Number,
  by: Schema.String,
  text: Schema.String,
  state: Schema.Literals(["open", "sent", "resolved"]),
  replies: Schema.Array(ReplySchema),
})

export const VersionSchema = Schema.Struct({
  n: Schema.Number,
  minutesAgo: Schema.Number,
  url: Schema.String,
})

export type ReplyRow = Schema.Schema.Type<typeof ReplySchema>
export type CommentRow = Schema.Schema.Type<typeof CommentSchema>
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
