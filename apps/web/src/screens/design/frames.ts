// spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client"
import { Schema } from "effect"

export const ReplySchema = Schema.Struct({ by: Schema.String, text: Schema.String })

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

const snapshotAddress = /^https:\/\/(proto\.[a-z0-9-]+\.[a-z]{2,})\/[a-z0-9-]+\/v([1-9][0-9]*)$/i

export function isPrototypeVersion(version: VersionRow): boolean {
  const match = snapshotAddress.exec(version.url)
  if (!match || Number(match[2]) !== version.n) return false
  const host = match[1]?.toLowerCase()
  return host !== "proto.slop.tech" && host !== "proto.slop.cash"
}

export const commentVariant = { open: "warning", sent: "info", resolved: "success" } as const

export const threadOf = (value: unknown): string | undefined =>
  typeof value === "object" && value !== null && "thread" in value && typeof value.thread === "string" ? value.thread : undefined
