// spec/checks/index.md, "Checks declares its cross-area wires and read tool"
import { Schema } from "effect"
import type { InstanceKey } from "./kit.ts"
import { ids } from "./ids.ts"
import { fingerprint } from "./store.ts"
import { AdditionalExpectations, coordinate, maxExpectations, ServerProbe } from "@repo/check-report"

export { AdditionalExpectations, ExpectationIndex, ServerProbe } from "@repo/check-report"

/** @throws {never} */
export function cleanStoryTitle(title: string) {
  return title.trim().replace(/^Story:\s*/, "").replaceAll("`", "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim()
}

export const planCharacters = 128000
export const ApiChecks = Schema.Array(Schema.Struct({
  story: Schema.NonEmptyString.check(Schema.isMaxLength(120)),
  method: Schema.Literals(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  path: Schema.String.check(Schema.isPattern(/^\/api(?:\/(?::[A-Za-z]\w*|[A-Za-z0-9_-][A-Za-z0-9_.-]*))*$/), Schema.isMaxLength(180)),
  status: Schema.Union([
    Schema.Int.check(Schema.isBetween({ minimum: 200, maximum: 299 })),
    Schema.Int.check(Schema.isBetween({ minimum: 400, maximum: 499 })),
  ]),
})).check(Schema.isMinLength(1), Schema.isMaxLength(maxExpectations))

/** @throws {never} */
export function checkedApiKey(sha: string, requirements: string, checks: typeof ApiChecks.Type) {
  return fingerprint([sha, requirements, ...checks.flatMap(({ story, method, path, status }) => [story, method, path, String(status)])])
}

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

// spec/hosting/index.md, "Story: Preview every change"; spec/review/index.md, "Story: Share a prototype with a client"
/** @throws {never} */
export function previewAddress(url: string, site?: string) {
  const address = /^https:\/\/(tenant(?:-stage)?|app-[a-f0-9]{32}--(?:preview|stage))\.slop\.tech\/_slop\/(preview|review)\/([a-f0-9]{64})\/([a-f0-9]{40})\/$/.exec(url)
  if (!address) return undefined
  const [, label, kind, token, sha] = address
  if (!label || (kind !== "preview" && kind !== "review") || !token || !sha) return undefined
  const staging = label.endsWith("-stage")
  if (site === "slop.tech" && staging || site === "staging.slop.tech" && !staging) return undefined
  const ingress = staging ? "tenant-stage.slop.tech" as const : "tenant.slop.tech" as const
  return { ingress, dedicated: label.startsWith("app-"), kind, token, sha } as const
}

/** @throws {never} */
export function stagingAppOrigin(org: string, project: string) {
  return `https://${org.slice(4).toLowerCase()}--${project.slice(4).toLowerCase()}--stage.slop.tech`
}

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
export function revisionChecksKey(ref: string, sha: string) {
  return checksRunKey(checksRunKey(ref, sha), "latest")
}

/** @throws {never} */
export function matchesCheckRun(key: string | undefined, ref: string, sha: string) {
  const first = checksRunKey(ref, sha)
  if (key === first) return true
  if (!key?.startsWith(first + ":")) return false
  const attempt = key.slice(first.length + 1)
  return Boolean(ids.parse("RunId", attempt) || ids.parse("ContainerId", attempt))
}

/** @throws {never} */
export const pushId: (repo: Pick<SourceRevision, "org" | "project">, ref: string, sha: string) => string = (repo, ref, sha) => {
  return `repo:${repo.org}/${repo.project}:${ref}:${sha}`
}

export const revisionWindowSeconds = 6 * 60 * 60
export const stageSeconds = Schema.Int.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(revisionWindowSeconds))

// spec/containers/index.md, "A cold container is provisioned while its project is not stopped, and is ready once its cache is restored"
export const boatAcceptsCommands = Schema.is(Schema.Literals(["ready", "idle", "running"]))

// spec/containers/index.md, "On a trial, a container's outbound traffic reaches only package registries, GitHub and the agent vendors' APIs, and a refused request logs its reason"
export const TRIAL_OUTBOUND_ALLOWLIST: ReadonlyArray<string> = [
  "registry.npmjs.org",
  "pypi.org",
  "crates.io",
  "github.com",
  "api.github.com",
  "api.anthropic.com",
  "api.openai.com",
  "generativelanguage.googleapis.com",
  "api.x.ai",
]

/** @throws {never} */
export function networkPolicyForTrial(onTrial: boolean) {
  return onTrial ? { mode: "allow", allow: TRIAL_OUTBOUND_ALLOWLIST } as const : { mode: "open" } as const
}

// spec/checks/index.md, "The leased container reports results for the revision it actually checked"
export const downloadPinnedTool = 'curl --fail --silent --show-error --retry 2 --connect-timeout 10 --proto "=https" --proto-redir "=https"'

export const RevisionSetupFailure = Schema.Literals([
  "access", "capacity", "provision", "startupTimeout", "bootstrap", "checkout", "network", "verification", "deadline", "upload", "report", "interrupted", "workflow",
])
export type RevisionSetupFailure = typeof RevisionSetupFailure.Type

export const AppSchedule = Schema.String.check(Schema.isPattern(/^(?:\*|\*\/[1-9]|\*\/[1-5][0-9]|[0-9]|[1-5][0-9]) (?:\*|[0-9]|1[0-9]|2[0-3]) \* \* \*$/))
export const AppBinding = Schema.String.check(Schema.isPattern(/^(?!ASSETS$)[A-Z][A-Z0-9_]{0,62}$/))
export const AppCookie = Schema.String.check(Schema.isPattern(/^__Host-[a-zA-Z][a-zA-Z0-9_-]{0,55}$/), Schema.isPattern(/^__Host-(?!(?:vc|vibecloud)[_-])/i))
export const AppService = Schema.Struct({
  name: AppBinding,
  entrypoint: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[a-zA-Z][a-zA-Z0-9_]{0,62}$/))),
})
export const AppResources = Schema.Struct({
  database: Schema.NullOr(AppBinding),
  buckets: Schema.Array(AppBinding).check(Schema.isMaxLength(8)),
  postgres: Schema.optionalKey(AppBinding),
  services: Schema.optionalKey(Schema.Array(AppService).check(Schema.isMaxLength(16))),
  secrets: Schema.optionalKey(Schema.Array(AppBinding).check(Schema.isMaxLength(32))),
  settings: Schema.optionalKey(Schema.Array(AppBinding).check(Schema.isMaxLength(16))),
  generatedKeys: Schema.optionalKey(Schema.Array(AppBinding).check(Schema.isMaxLength(8))),
  email: Schema.optionalKey(AppBinding),
  schedules: Schema.optionalKey(Schema.Array(AppSchedule).check(Schema.isMaxLength(8))),
  origins: Schema.optionalKey(Schema.Array(AppBinding).check(Schema.isMaxLength(8))),
  readOnly: Schema.optionalKey(Schema.Literal(true)),
  sessionCookie: Schema.optionalKey(AppCookie),
  downloads: Schema.optionalKey(Schema.Literal(true)),
  checkedApi: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))),
  previewRead: Schema.optionalKey(Schema.Struct({
    path: Schema.String.check(Schema.isPattern(/^\/api(?:\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)*$/), Schema.isMaxLength(180)),
    status: Schema.Union([Schema.Int.check(Schema.isBetween({ minimum: 200, maximum: 299 })), Schema.Literals([401, 403])]),
  })),
  migrations: Schema.optionalKey(Schema.Literal(true)),
})

export interface RevisionAsset {
  readonly path: string
  readonly content: Uint8Array
}

export type RevisionServer = typeof AppResources.Type & {
  readonly code: Uint8Array
  readonly mode: "api" | "worker"
}

export const AppRequirements = Schema.Array(Schema.Union([
  Schema.Struct({ kind: Schema.Literal("service"), ...AppService.fields }),
  Schema.Struct({ kind: Schema.Literals(["secret_text", "plain_text", "hyperdrive", "send_email", "generated"]), name: AppBinding }),
])).check(Schema.isBetweenLength(1, 74))

export const AppAccessRequest = Schema.Struct({
  org: SourceRevisionSchema.fields.org,
  project: SourceRevisionSchema.fields.project,
  ref: SourceRevisionSchema.fields.ref,
  sha: SourceRevisionSchema.fields.sha,
  requirements: AppRequirements,
})
export type AppAccessRequest = typeof AppAccessRequest.Type

export const connectionLabel = {
  hyperdrive: "PostgreSQL", service: "Worker services", send_email: "Email",
  secret_text: "Secrets", plain_text: "Settings", generated: "Signing keys",
} as const

export const AppConnectionPin = Schema.Struct({
  ref: SourceRevisionSchema.fields.ref,
  requirements: AppRequirements,
  stamp: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
})

export const RevisionArtifactSchema = Schema.Struct({
  scriptName: Schema.NonEmptyString,
  etag: Schema.NonEmptyString,
  storage: Schema.optionalKey(Schema.Literals(["database", "databaseAndFiles", "postgres", "postgresAndFiles"])),
  connections: Schema.optionalKey(Schema.Union([AppConnectionPin, AppConnectionPin.fields.stamp])),
  checkedApi: AppResources.fields.checkedApi,
  schedules: AppResources.fields.schedules,
  sessionCookie: AppResources.fields.sessionCookie,
  downloads: AppResources.fields.downloads,
  migrations: AppResources.fields.migrations,
})

export const RevisionServerIssue = Schema.Literals([
  "appWorkspace", "serverEntry", "serverBinding", "serverStorage", "serverPostgres", "serverJourney", "serverPersistence", "serverCheckMissing",
  "serverPreviewPage", "serverPreviewRead", "serverMigration", "serverSecret", "serverMail", "serverSchedule", "serverService",
  "serverBrowser", "serverClient", "serverInteraction", "serverBrowserSetup",
])
const ImportError = Schema.Literals(["ESBUILD_EXPORT", "ESBUILD_RESOLVE"])
export const isBundleImport = Schema.is(ImportError)
const Diagnostic = Schema.Struct({
  code: Schema.Union([Schema.String.check(Schema.isPattern(/^TS[1-9][0-9]{3,4}$/)), ImportError]),
  line: coordinate,
  column: coordinate,
})
export const CompilerFinding = Schema.Struct({
  file: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  ...Diagnostic.fields,
  closing: Schema.optionalKey(Schema.Struct({ token: Schema.Literals([")", "]", "}"]), replace: Schema.Boolean })),
  related: Schema.optionalKey(Schema.Array(Diagnostic).check(Schema.isBetweenLength(1, 11))),
}).check(Schema.makeFilter(finding => (!finding.closing || !isBundleImport(finding.code)) &&
  !finding.related?.some(row => isBundleImport(row.code) !== isBundleImport(finding.code))))
export const TestFinding = Schema.Struct({
  file: CompilerFinding.fields.file,
  line: coordinate,
  reason: Schema.Literals(["assertion", "timeout", "exception", "generatedOnly"]),
})
export const VerificationPhase = Schema.Literals(["Models", "Simulation", "Types", "Proofs", "Tests", "Stories", "Browser", "Review", "Replay"])
export const RevisionActivity = Schema.Struct({
  runKey: Schema.NonEmptyString,
  step: Schema.Union([Schema.Literals(["Checkout", "Install", "Generate", "Verify", "Package", "Report"]), VerificationPhase]),
})
export const RepairFocus = Schema.Union([
  CompilerFinding, TestFinding,
  Schema.Struct({ script: Schema.Literals(["import", "syntax", "name", "type"]), line: coordinate, column: coordinate }),
  Schema.Struct({ assertion: coordinate, order: Schema.optionalKey(Schema.Literal(true)), unseen: Schema.optionalKey(AdditionalExpectations) }),
  Schema.Struct({ control: coordinate, disabled: Schema.optionalKey(Schema.Literal(true)) }),
  Schema.Literals(["backend", "database", "list", "sharing", "selector", "forward", "reload", "console"]),
])
export const ExplorationIssue = Schema.Literals(["staleSpec", "listResponse", "explorerPage", "explorerTimeout", "explorerReload", "explorerEmpty", "explorerConsole"])
const revisionIssue = Schema.Union([RevisionServerIssue, ExplorationIssue, Schema.Literals([
  "unsupportedToolchain", "staleLockfile", "contractTools", "missingDependency", "network", "timeout",
  "invalidReport", "invalidArtifact", "previewUpload", "incompatibleTypes", "unproved",
])])
export type RevisionIssue = typeof revisionIssue.Type

// spec/checks/index.md, "A run finds each rule broken, held on traces or held by proof, and a rule it did not reach keeps its last finished state"
export const ruleEvidenceBytes = 256 * 1024
const evidenceSize = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length
const RuleEvidence = Schema.Struct({
  id: Schema.NonEmptyString,
  hash: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  state: Schema.Literals(["proved", "tested", "failing", "unchecked"]),
  quint: Schema.optionalKey(Schema.NonEmptyString),
})
export const RuleEvidenceList = Schema.Array(Schema.Struct({
  file: Schema.NonEmptyString,
  story: Schema.NonEmptyString,
  body: Schema.NonEmptyString,
  rules: Schema.Array(RuleEvidence).check(Schema.isMinLength(1), Schema.makeFilter(rules =>
    new Set(rules.map(rule => rule.id)).size === rules.length)),
})).check(Schema.makeFilter(stories =>
  new Set(stories.map(({ file, story }) => JSON.stringify([file, story]))).size === stories.length &&
  stories.every(story => evidenceSize(story) <= 32 * 1024) && evidenceSize(stories) <= ruleEvidenceBytes))
export const StoredRuleEvidence = Schema.Struct({
  runKey: Schema.NonEmptyString,
  sha: SourceRevisionSchema.fields.sha,
  checking: Schema.Boolean,
  rules: RuleEvidenceList,
})

export const RevisionChecksSchema = Schema.Struct({
  source: SourceRevisionSchema,
  rules: Schema.optionalKey(RuleEvidenceList),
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
      compiler: Schema.optionalKey(CompilerFinding),
      testFinding: Schema.optionalKey(TestFinding),
      probe: Schema.optionalKey(ServerProbe),
      missing: Schema.optionalKey(AppRequirements),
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
