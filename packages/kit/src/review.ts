// spec/review/index.md, "Story: Comment and approve as a client"
import { Schema } from "effect"

const coordinate = Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 100 }))
const sequence = Schema.Int.check(Schema.isGreaterThan(0))

export const ReviewComment = Schema.Struct({
  n: sequence, v: sequence, x: coordinate, y: coordinate,
  by: Schema.String, text: Schema.String,
  state: Schema.Literals(["open", "sent", "resolved"]),
  replies: Schema.Array(Schema.Struct({ n: sequence, by: Schema.String, text: Schema.String })),
})
