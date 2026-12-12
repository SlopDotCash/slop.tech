// spec/projects/index.md, "Story: Keep my work mine"
import { Schema } from "effect"
import { SourceRevisionSchema } from "./source-revision.ts"

const sha = SourceRevisionSchema.fields.sha
const isSourceRef = Schema.is(SourceRevisionSchema.fields.ref)
const branch = Schema.String.check(Schema.makeFilter((name) => isSourceRef(`refs/heads/${name}`)))
const offset = Schema.Int.check(Schema.isGreaterThan(0))
const selection = { branch, head: sha, selected: sha, action: Schema.Literals(["undo", "restore"]) }
export const SourceSelection = Schema.Struct(selection)
export const SourceRecovery = Schema.Struct({ ...selection, tree: sha })
export type SourceRecovery = typeof SourceRecovery.Type

export const SourceRequest = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("history"),
    branch: Schema.optional(branch),
    head: Schema.optional(sha),
    start: Schema.optional(offset),
  }),
  Schema.Struct({ kind: Schema.Literal("compare"), ...selection }),
])
export type SourceRequest = typeof SourceRequest.Type

export const SourceHistory = Schema.Struct({
  kind: Schema.Literal("history"),
  branch,
  branches: Schema.Array(branch),
  head: sha,
  next: Schema.optional(offset),
  commits: Schema.Array(Schema.Struct({
    sha, author: Schema.String, date: Schema.String, message: Schema.String,
  })),
})
export const SourceComparison = Schema.Struct({
  kind: Schema.Literal("compare"),
  tree: sha,
  diff: Schema.String,
  stats: Schema.String,
  truncated: Schema.Boolean,
})
export const SourceResult = Schema.Union([SourceHistory, SourceComparison])
export type SourceResult = typeof SourceResult.Type

export const ExportReceipt = Schema.Struct({
  filename: Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9_-]+\.tar\.gz$/)),
  sha,
  digest: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  size: Schema.Int.check(Schema.isGreaterThan(0)),
  expires: Schema.Int,
  href: Schema.String.check(Schema.isPattern(/^\/api\/v1\/git\/archive\?/)),
})
