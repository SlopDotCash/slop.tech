// spec/review/index.md, "Story: Comment and approve as a client"
import { Schema } from "effect"
import { SourceRevisionSchema } from "./source-revision.ts"

export const ReviewSource = Schema.Struct({ threadId: Schema.NonEmptyString, sha: SourceRevisionSchema.fields.sha })
export const ReviewGrant = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9_-]{43}$/))

const coordinate = Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 100 }))
const sequence = Schema.Int.check(Schema.isGreaterThan(0))

export const ReviewComment = Schema.Struct({
  n: sequence, v: sequence, x: coordinate, y: coordinate, pinned: Schema.optional(Schema.Boolean),
  by: Schema.String, text: Schema.String,
  state: Schema.Literals(["open", "sent", "resolved"]),
  replies: Schema.Array(Schema.Struct({ n: sequence, by: Schema.String, text: Schema.String })),
})
