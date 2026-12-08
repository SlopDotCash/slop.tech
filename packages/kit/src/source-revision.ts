// spec/checks/index.md, "Checks declares its cross-area wires and read tool"
import { Schema } from "effect"

export const SourceRevisionSchema = Schema.Struct({
  id: Schema.String.check(Schema.isMinLength(1)),
  org: Schema.String,
  project: Schema.String,
  ref: Schema.String.check(Schema.isPattern(/^refs\/heads\/[^\s]+$/)),
  sha: Schema.String.check(Schema.isPattern(/^[a-f0-9]{40}$/)),
})

export type SourceRevision = typeof SourceRevisionSchema.Type
