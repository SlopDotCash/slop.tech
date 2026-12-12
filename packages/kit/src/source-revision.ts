// spec/checks/index.md, "Checks declares its cross-area wires and read tool"
import { Schema } from "effect"
import type { InstanceKey } from "./kit.ts"

export const ListingSchema = Schema.Struct({
  title: Schema.NonEmptyString.check(Schema.isMaxLength(120)),
  description: Schema.NonEmptyString.check(Schema.isMaxLength(320)),
  image: Schema.optional(Schema.String.check(Schema.isPattern(/^https:\/\/[^\s?#@]+$/))),
})

export const SourceRevisionSchema = Schema.Struct({
  id: Schema.String.check(Schema.isMinLength(1)),
  org: Schema.String,
  project: Schema.String,
  ref: Schema.String.check(Schema.isPattern(/^refs\/heads\/[^\s]+$/)),
  sha: Schema.String.check(Schema.isPattern(/^[a-f0-9]{40}$/)),
})

export type SourceRevision = typeof SourceRevisionSchema.Type

// spec/hosting/index.md, "Story: Ship to production safely"
const positive = Schema.Int.check(Schema.isGreaterThan(0))

export const ReleasePin = Schema.Struct({
  revisionId: SourceRevisionSchema.fields.id,
  sha: SourceRevisionSchema.fields.sha,
  version: positive,
  requestSeq: positive,
})

export type ReleasePin = typeof ReleasePin.Type

/** @throws {never} */
export const checksRunKey: (thread: string, runId: string | number) => InstanceKey = (thread, runId) => {
  return `${thread}:${runId}` as InstanceKey
}

/** @throws {never} */
export const pushId: (repo: Pick<SourceRevision, "org" | "project">, ref: string, sha: string) => string = (repo, ref, sha) => {
  return `repo:${repo.org}/${repo.project}:${ref}:${sha}`
}

const stageSeconds = Schema.Int.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(600))

export const RevisionArtifactSchema = Schema.Struct({
  scriptName: Schema.NonEmptyString,
  etag: Schema.NonEmptyString,
})

const revisionIssue = Schema.Literals([
  "unsupportedToolchain", "staleLockfile", "missingDependency", "network", "timeout",
  "invalidReport", "invalidArtifact", "incompatibleTypes", "unproved", "staleSpec",
])
export type RevisionIssue = typeof revisionIssue.Type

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
      issue: Schema.optionalKey(revisionIssue),
    }),
    Schema.Struct({
      kind: Schema.Literal("failed"),
      seconds: Schema.Tuple([]),
      failedSeconds: Schema.Literal(0),
    }),
  ]),
})

export type RevisionChecks = typeof RevisionChecksSchema.Type
