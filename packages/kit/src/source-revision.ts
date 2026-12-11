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

const stageSeconds = Schema.Int.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(600))

export const RevisionArtifactSchema = Schema.Struct({
  scriptName: Schema.NonEmptyString,
  etag: Schema.NonEmptyString,
})

export const RevisionChecksSchema = Schema.Struct({
  source: SourceRevisionSchema,
  outcome: Schema.Union([
    Schema.Struct({
      kind: Schema.Literal("passed"),
      seconds: Schema.Array(stageSeconds).check(Schema.isBetweenLength(10, 10)),
      artifact: RevisionArtifactSchema,
    }),
    Schema.Struct({
      kind: Schema.Literal("failed"),
      seconds: Schema.Array(stageSeconds).check(Schema.isMaxLength(9)),
      failedSeconds: stageSeconds,
    }),
    Schema.Struct({
      kind: Schema.Literal("failed"),
      seconds: Schema.Tuple([]),
      failedSeconds: Schema.Literal(0),
    }),
  ]),
})

export type RevisionChecks = typeof RevisionChecksSchema.Type
