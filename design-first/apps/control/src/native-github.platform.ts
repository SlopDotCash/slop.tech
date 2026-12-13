// spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits"
import { Schema } from "effect"
import {
  nativeDigest as hash, githubNativeArchive, githubNativeClient, githubNativeLedger, GitHubNativeBinding, type GitHubNativeOperation, getBundle, versionBundle, type bundleStoreOf, ids,
  type NativeGitHubAuthority, type NativeJob,
} from "@vc/kit"
import { type GitHubSource, SourceRefused, type ProjectSource } from "./github.platform.ts"

const publisher = Schema.fromJsonString(Schema.Struct({
  environment: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_.-]{1,128}$/)),
  publisherKey: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9+/]{43}=$/)),
}))
const file = Schema.Struct({ encoding: Schema.Literal("base64"), content: Schema.NonEmptyString })
const workflow = Schema.Struct({
  id: Schema.Int.check(Schema.isGreaterThan(0)), state: Schema.Literal("active"),
  path: Schema.Literal(".github/workflows/slop-native.yml"),
})
const grant = Schema.Struct({
  org: Schema.String, project: Schema.String, build: Schema.Int, sha: Schema.String, digest: Schema.String, binding: Schema.String,
})
const refused = (): never => { throw new SourceRefused("Verify the native workflow, protected environment and publisher key on the connected GitHub main branch.") }
export function nativeGitHub(github: GitHubSource, storage: ReturnType<typeof bundleStoreOf>) {
  const { db, setup } = github
  const ledger = githubNativeLedger({
    run: (sql) => db.prepare(sql).run(),
    rows: async <R>(sql: string, ...binds: (string | number)[]) => (await db.prepare(sql).bind(...binds).all<R>()).results,
  })
  const authorize: NativeGitHubAuthority["authorize"] = async (org, project) => {
    const current = await github.binding({ org, project })
    if (!current?.active || !current.epoch || current.suspended || !current.workflow || !current.workflow_id || current.branch !== "main") return refused()
    const service = URL.parse(setup.origin)
    if (!service || service.protocol !== "https:" || service.origin !== setup.origin) return refused()
    const access = await github.issueAccess(current, true)
    const base = "/repos/" + current.repo
    const read = (path: string) => github.request(access.token, base + path)
    const [config, manifest, primary, repository] = await Promise.all([
      read("/contents/.slop/native/publisher.json?ref=main"), read("/actions/workflows/slop-native.yml"), read("/actions/workflows/" + current.workflow_id), read(""),
    ])
    const repo = Schema.decodeUnknownSync(Schema.Struct({
      id: Schema.Int, private: Schema.Literal(true), default_branch: Schema.Literal("main"),
    }))(repository)
    if (repo.id !== current.repository) return refused()
    const selected = Schema.decodeUnknownSync(Schema.Struct({ state: Schema.Literal("active"), path: Schema.String }))(primary)
    if (selected.path !== ".github/workflows/" + current.workflow) return refused()
    const data = Schema.decodeUnknownSync(file)(config)
    const signing = Schema.decodeUnknownSync(publisher)(atob(data.content.replace(/\s/g, "")))
    const environment = Schema.decodeUnknownSync(Schema.Struct({
      protection_rules: Schema.Array(Schema.Struct({ type: Schema.String })),
    }))(await read("/environments/" + encodeURIComponent(signing.environment)))
    if (!environment.protection_rules.some((rule) => rule.type === "required_reviewers")) return refused()
    const target = Schema.decodeUnknownSync(workflow)(manifest)
    const now = await github.binding({ org, project })
    if (!now?.active || now.suspended || now.epoch !== current.epoch || now.installation !== current.installation ||
        now.repository !== current.repository || now.repo !== current.repo || now.workflow_id !== current.workflow_id) return refused()
    const binding = Schema.decodeUnknownSync(GitHubNativeBinding)({
      githubCI: true, githubRepo: current.repo, repositoryId: current.repository, installationId: String(current.installation),
      nativeWorkflowId: target.id, mirrorAuthority: { epoch: current.epoch }, ...signing,
    })
    return { binding, token: access.token, expiresAt: Date.parse(access.expires_at) }
  }
  const files = async (project: ProjectSource, build: number, sha: string) => {
    const org = ids.parse("OrgId", project.org)
    const id = ids.parse("ProjectId", project.project)
    if (!org || !id || storage.kind !== "wired" || !Number.isSafeInteger(build) || build < 1) return refused()
    const bundle = await getBundle(storage.store, versionBundle({ org, project: id }, build))
    if (!bundle || bundle.commit !== sha) return refused()
    return JSON.stringify(bundle.files)
  }
  const client: NativeGitHubAuthority["client"] = async (source) => {
    const current = await authorize(source.org, source.project)
    if (!current) return refused()
    const build = Number(source.id)
    const sha256 = await hash(await files(source, build, source.sha))
    const ticket = crypto.randomUUID()
    await db.batch([
      db.prepare("CREATE TABLE IF NOT EXISTS native_clients (ticket TEXT PRIMARY KEY, org TEXT, project TEXT, build INTEGER, sha TEXT, digest TEXT, binding TEXT, expires INTEGER)"),
      db.prepare("DELETE FROM native_clients WHERE expires <= unixepoch()"),
      db.prepare("INSERT INTO native_clients VALUES (?,?,?,?,?,?,?,unixepoch()+900)")
        .bind(await hash(ticket), source.org, source.project, build, source.sha, sha256, JSON.stringify(current.binding)),
    ])
    return { sha256, url: setup.origin + "/api/v1/native/client?ticket=" + ticket }
  }
  const runner = githubNativeClient({ authorize, client, ledger }, githubNativeArchive, setup.api)
  const checked = async (operation: GitHubNativeOperation) => {
    const { build, binding, client } = operation
    const digest = await hash(await files(build, build.build, build.ref))
    const now = await github.binding(build)
    return digest === client.sha256 && now?.active === 1 && !now.suspended && now.epoch === binding.mirrorAuthority.epoch &&
      now.branch === "main" && now.repo === binding.githubRepo && now.repository === binding.repositoryId &&
      String(now.installation) === binding.installationId && !!now.workflow_id
  }
  const download = async (url: URL, current: (person: string, operation: GitHubNativeOperation) => Promise<boolean>) => {
    const ticket = url.searchParams.get("ticket")
    if (!ticket || ticket.length !== 36 || url.origin !== setup.origin || url.pathname !== "/api/v1/native/client") return refused()
    const found = await db.prepare("SELECT org,project,build,sha,digest,binding FROM native_clients WHERE ticket = ? AND expires > unixepoch()")
      .bind(await hash(ticket)).first()
    const row = Schema.decodeUnknownSync(grant)(found)
    const active = await db.prepare("SELECT id FROM native_github_operation WHERE track = '' AND json_extract(body,'$.operation.client.url') = ?")
      .bind(url.href).first<string>("id")
    const record = active && await ledger.read(active)
    if (!record || record.authorized !== "prepare" || !record.owner || record.expired || record.receipt) return refused()
    const { build, client } = record.operation
    if (build.org !== row.org || build.project !== row.project || build.build !== row.build || build.ref !== row.sha || client.sha256 !== row.digest) return refused()
    const access = await authorize(row.org, row.project)
    if (JSON.stringify(access?.binding) !== row.binding) return refused()
    const body = await files(row, row.build, row.sha)
    if (await hash(body) !== row.digest || !await current(record.owner, record.operation)) return refused()
    const consumed = await db.prepare("DELETE FROM native_clients WHERE ticket = ? AND expires > unixepoch() RETURNING ticket")
      .bind(await hash(ticket)).first<string>("ticket")
    if (!consumed) return refused()
    return body
  }
  const history = async (org: string, project: string, target: NativeJob["target"]) => {
    const access = await authorize(org, project)
    if (!access) return refused()
    const jobs = await ledger.history(org, project, target, access.binding.mirrorAuthority.epoch)
    return Promise.all(jobs.map((id) => runner.job(id)))
  }
  return { ...runner, checked, download, history, origin: setup.origin }
}
