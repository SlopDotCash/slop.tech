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

// spec/handoff/index.md, "Only the paired computer can offer edits for its owner to review"
export const viewPath = /^src\/(?:App\.tsx|styles\.css|components\/[A-Za-z][A-Za-z0-9_-]*\.tsx)$/

const View = Schema.Struct({
  path: Schema.String.check(Schema.isPattern(viewPath)),
  content: Schema.String.check(Schema.makeFilter((text) => text.trim().length > 0 && !text.includes("\0") && text.isWellFormed())),
})

const Edits = Schema.Struct({
  baseSha: SourceRevisionSchema.fields.sha,
  note: Schema.NonEmptyString.check(
    Schema.isMaxLength(500), Schema.makeFilter((text) => text.trim().length > 0 && !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text)),
  ),
  files: Schema.Array(View).check(Schema.isMinLength(1), Schema.isMaxLength(100)),
})
const bounded = Schema.makeFilter(({ baseSha, note, files }: typeof Edits.Type) =>
  new Set(files.map((file) => file.path)).size === files.length &&
  new TextEncoder().encode(JSON.stringify({ baseSha, note, files })).length <= 128 * 1024)
export const CheckpointInput = Edits.check(bounded)
export const CheckpointSchema = Schema.Struct({
  ...Edits.fields, id: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
}).check(bounded)
export type Checkpoint = typeof CheckpointSchema.Type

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

// spec/containers/index.md, "A cold container is provisioned while its project is not stopped, and is ready once its cache is restored"
export const boatAcceptsCommands = Schema.is(Schema.Literals(["ready", "idle", "running"]))

// spec/checks/index.md, "The leased container reports results for the revision it actually checked"
export const downloadPinnedTool = 'curl --fail --silent --show-error --retry 2 --connect-timeout 10 --proto "=https" --proto-redir "=https"'

export const RevisionSetupFailure = Schema.Literals([
  "access", "capacity", "provision", "startupTimeout", "bootstrap", "checkout", "network", "verification", "upload", "report",
])
export type RevisionSetupFailure = typeof RevisionSetupFailure.Type

export const RevisionArtifactSchema = Schema.Struct({
  scriptName: Schema.NonEmptyString,
  etag: Schema.NonEmptyString,
  storage: Schema.optionalKey(Schema.Literals(["database", "databaseAndFiles"])),
})

export const RevisionServerIssue = Schema.Literals(["serverEntry", "serverBinding", "serverPostgres", "serverJourney", "serverCheckMissing"])
export const ServerProbe = Schema.Struct({
  request: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
  method: Schema.Literals(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]),
  status: Schema.Int.check(Schema.isBetween({ minimum: 100, maximum: 599 })),
})
const revisionIssue = Schema.Union([RevisionServerIssue, Schema.Literals([
  "unsupportedToolchain", "staleLockfile", "missingDependency", "network", "timeout",
  "invalidReport", "invalidArtifact", "incompatibleTypes", "unproved", "staleSpec",
])])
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
      probe: Schema.optionalKey(ServerProbe),
    }),
    Schema.Struct({
      kind: Schema.Literal("failed"),
      seconds: Schema.Tuple([]),
      failedSeconds: Schema.Literal(0),
      setupFailure: Schema.optionalKey(RevisionSetupFailure),
    }),
  ]),
})

export type RevisionChecks = typeof RevisionChecksSchema.Type
