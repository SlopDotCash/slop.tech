// spec/projects/index.md, "Story: Use GitHub as the source of truth"
import type { D1DatabaseLike } from "./db.vibe"
import { allPktLines, concatBytes, parseReport } from "./git-wire.platform.ts"

export interface ProjectSource { readonly org: string; readonly project: string }
export interface GitRemote { readonly remote: string; readonly authorization: string }
export interface GitHubBinding extends ProjectSource {
  readonly installation: number
  readonly repository: number
  readonly repo: string
  readonly branch: string
  readonly head: string
  readonly active: number
  readonly workflow: string
  readonly workflow_id: number
  readonly suspended?: number
  readonly epoch?: string
}
export interface GitHubSetup {
  readonly appId: string
  readonly privateKey: string
  readonly clientId: string
  readonly clientSecret: string
  readonly webhookSecret: string
  readonly origin: string
  readonly api?: string
  readonly oauth?: string
  readonly git?: string
  readonly openInternal: (project: ProjectSource) => Promise<GitRemote>
}
interface Repository { readonly id: number; readonly full_name: string; readonly permissions?: { readonly admin?: boolean } }
interface Ref { readonly object: { readonly sha: string } }
interface Token { readonly token: string; readonly expires_at: string }
interface WorkflowContext { readonly binding: GitHubBinding; readonly token: string; readonly base: string; readonly workflowId: number }
interface WorkflowRun {
  readonly id: number; readonly workflow_id: number; readonly head_sha: string; readonly head_branch: string
  readonly status: string; readonly conclusion: string | null; readonly event: string; readonly run_attempt: number; readonly run_started_at: string
  readonly repository: Repository; readonly head_repository: Repository; readonly html_url: string
}
interface Artifact {
  readonly id: number; readonly name: string; readonly size_in_bytes: number; readonly expired: boolean
  readonly digest: string | null; readonly created_at: string; readonly workflow_run?: { readonly id: number; readonly head_sha: string }
}
interface Grant extends ProjectSource { readonly epoch: string; readonly person: string; readonly repo: string; readonly branch: string; readonly workflow: string; readonly expires: number }
const utf8 = new TextEncoder()
const decode = new TextDecoder()
const zero = "0".repeat(40)
const sha = /^[0-9a-f]{40}$/
const maximumPack = 32 * 1024 * 1024
const keyOf = (project: ProjectSource) => [project.org, project.project] as const
const sameRepo = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const encode = (value: unknown) => btoa(JSON.stringify(value)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_")
export class SourceRefused extends Error {
  readonly status: number
  constructor(message: string, status = 409) { super(message); this.status = status }
}
class GitHubRejected extends SourceRefused {}
function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new SourceRefused("Invalid GitHub response.", 502)
  return value as Record<string, unknown>
}
function integer(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) throw new SourceRefused("Invalid GitHub identifier.", 502)
  return value
}
function string(value: unknown): string {
  if (typeof value !== "string") throw new SourceRefused("Invalid GitHub text.", 502)
  return value
}
function commit(value: unknown): string {
  const result = string(value)
  if (!sha.test(result)) throw new SourceRefused("Invalid Git commit.", 502)
  return result
}
function repository(value: unknown): Repository {
  const r = record(value)
  const permissions = r.permissions === undefined ? undefined : record(r.permissions)
  return { id: integer(r.id), full_name: string(r.full_name), permissions: permissions === undefined ? undefined : { admin: permissions.admin === true } }
}
function privateRepository(value: unknown): Repository {
  if (record(value).private !== true) throw new SourceRefused("Choose a private GitHub repository for your project.", 403)
  return repository(value)
}
export function sourceTarget(value: unknown): { repo: string; branch: string; workflow: string } {
  const r = record(value)
  const repo = string(r.repo)
  const branch = string(r.branch)
  const workflow = r.workflow === undefined ? "" : string(r.workflow)
  if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repo) || repo.endsWith(".git") ||
      !/^[a-zA-Z0-9][a-zA-Z0-9/_-]*$/.test(branch) || branch.includes("//") || branch.endsWith("/") ||
      (workflow !== "" && !/^[a-zA-Z0-9_-]+\.ya?ml$/.test(workflow))) throw new SourceRefused("Choose owner/repository, a branch and a workflow filename.", 400)
  return { repo, branch, workflow }
}
async function bounded(response: Response): Promise<Uint8Array> {
  if (!response.ok || !response.body) throw new SourceRefused(`Git transport failed (${response.status}).`, 502)
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const item = await reader.read()
      if (item.done) break
      const chunk: unknown = item.value
      if (!(chunk instanceof Uint8Array)) throw new SourceRefused("Invalid repository bytes.", 502)
      size += chunk.byteLength
      if (size > maximumPack) throw new SourceRefused("Repository exceeds the 32 MiB sync limit. No branch was replaced.", 413)
      chunks.push(chunk)
    }
  } finally { await reader.cancel() }
  return concatBytes(chunks)
}
const packet = (text: string) => {
  const bytes = utf8.encode(text)
  return concatBytes([utf8.encode((bytes.length + 4).toString(16).padStart(4, "0")), bytes])
}
async function gitRequest(remote: GitRemote, path: string, body?: Uint8Array): Promise<Uint8Array> {
  const response = await fetch(remote.remote.replace(/\/$/, "") + path, {
    method: body === undefined ? "GET" : "POST", redirect: "error", signal: AbortSignal.timeout(60_000),
    headers: { authorization: remote.authorization, ...(body === undefined ? {} : { "content-type": `application/x-${path.slice(1)}-request` }) },
    body: body === undefined ? undefined : new Uint8Array(body),
  })
  return bounded(response)
}
export async function advertisedHead(remote: GitRemote, ref: string): Promise<string> {
  const bytes = await gitRequest(remote, "/info/refs?service=git-upload-pack")
  for (const line of allPktLines(bytes)) {
    const [value, name] = (decode.decode(line).split("\0")[0] ?? "").trim().split(" ")
    if (name === ref) return commit(value)
  }
  return ""
}
async function transferCommit(from: GitRemote, to: GitRemote, head: string, ref: string, expected: string, authorize: () => Promise<void>): Promise<void> {
  commit(head)
  if (expected !== "") commit(expected)
  const bytes = await gitRequest(from, "/git-upload-pack", concatBytes([packet(`want ${head} side-band-64k ofs-delta\n`), utf8.encode("0000"), packet("done\n")]))
  const chunks: Uint8Array[] = []
  for (const line of allPktLines(bytes)) {
    if (line[0] === 3) throw new SourceRefused("Git refused to read this revision.", 502)
    if (line[0] === 1) chunks.push(line.subarray(1))
  }
  const pack = concatBytes(chunks)
  if (decode.decode(pack.subarray(0, 4)) !== "PACK") throw new SourceRefused("Git did not return a complete pack.", 502)
  await authorize()
  const result = parseReport(await gitRequest(to, "/git-receive-pack", concatBytes([
    packet(`${expected || zero} ${head} ${ref}\0report-status\n`), utf8.encode("0000"), pack,
  ])))
  if (!result.unpacked || !result.statuses.includes(`ok ${ref}`)) throw new SourceRefused("The branch changed during sync. Both versions are preserved; reconcile them and retry.")
}
const initialized = new WeakMap<D1DatabaseLike, Promise<void>>()
function initializeSource(db: D1DatabaseLike): Promise<void> {
  const ready = initialized.get(db)
  if (ready) return ready
  const pending = db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS github_bindings (org TEXT NOT NULL, project TEXT NOT NULL, installation INTEGER NOT NULL, repository INTEGER NOT NULL, repo TEXT NOT NULL, branch TEXT NOT NULL, head TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, workflow TEXT NOT NULL DEFAULT '', workflow_id INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(org, project), UNIQUE(repository, branch))"),
    db.prepare("CREATE TABLE IF NOT EXISTS github_grants (nonce TEXT PRIMARY KEY, body TEXT NOT NULL, expires INTEGER NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS github_dispatches (org TEXT NOT NULL, project TEXT NOT NULL, repository INTEGER NOT NULL, workflow INTEGER NOT NULL, head TEXT NOT NULL, sent INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(org, project, repository, workflow, head))"),
    db.prepare("CREATE TABLE IF NOT EXISTS github_native_epochs (org TEXT NOT NULL, project TEXT NOT NULL, epoch TEXT NOT NULL, PRIMARY KEY(org, project))"),
    db.prepare("CREATE TABLE IF NOT EXISTS github_suspended (org TEXT NOT NULL, project TEXT NOT NULL, PRIMARY KEY(org, project))"),
  ]).then(() => undefined, error => { initialized.delete(db); throw error })
  initialized.set(db, pending)
  return pending
}

export async function sourceBinding(db: D1DatabaseLike, project: ProjectSource): Promise<GitHubBinding | undefined> {
  await initializeSource(db)
  const row = await db.prepare("SELECT b.*, s.project IS NOT NULL AS suspended, coalesce(e.epoch, '') AS epoch FROM github_bindings b LEFT JOIN github_suspended s USING (org, project) LEFT JOIN github_native_epochs e USING (org, project) WHERE b.org = ? AND b.project = ?")
    .bind(...keyOf(project)).first<GitHubBinding & { suspended: number }>()
  return row ?? undefined
}

export class GitHubSource {
  readonly db: D1DatabaseLike
  readonly setup: GitHubSetup
  constructor(db: D1DatabaseLike, setup: GitHubSetup) { this.db = db; this.setup = setup }
  async initialize(): Promise<void> {
    await initializeSource(this.db)
  }
  async binding(project: ProjectSource): Promise<GitHubBinding | undefined> {
    return sourceBinding(this.db, project)
  }
  async info(project: ProjectSource): Promise<{ binding: GitHubBinding | undefined; installUrl: string }> {
    const app = record(await this.request(await this.assertion(), "/app"))
    const slug = string(app.slug)
    if (String(integer(app.id)) !== this.setup.appId || !/^[a-zA-Z0-9_-]+$/.test(slug)) throw new SourceRefused("GitHub App configuration does not match.", 503)
    return { binding: await this.binding(project), installUrl: "https://github.com/apps/" + slug + "/installations/new" }
  }
  async begin(project: ProjectSource, person: string, target: unknown): Promise<string> {
    const input = sourceTarget(target)
    const prior = await this.binding(project)
    if (prior && (!sameRepo(prior.repo, input.repo) || prior.branch !== input.branch || (prior.workflow !== "" && prior.workflow !== input.workflow))) {
      throw new SourceRefused("This project is permanently bound to its original repository, branch and workflow.")
    }
    const epoch = prior?.epoch ?? await this.db.prepare("SELECT epoch FROM github_native_epochs WHERE org = ? AND project = ?").bind(...keyOf(project)).first<string>("epoch") ?? ""
    const nonce = crypto.randomUUID() + crypto.randomUUID()
    const expires = Date.now() + 600_000
    await this.db.prepare("DELETE FROM github_grants WHERE expires < ?").bind(Date.now()).run()
    await this.db.prepare("INSERT INTO github_grants VALUES (?, ?, ?)").bind(nonce, JSON.stringify({ ...project, person, ...input, expires, epoch }), expires).run()
    return `${this.setup.oauth ?? "https://github.com"}/login/oauth/authorize?${new URLSearchParams({ client_id: this.setup.clientId, redirect_uri: this.setup.origin + "/api/v1/source/callback", state: nonce }).toString()}`
  }
  async grant(nonce: string, person: string): Promise<Grant> {
    await this.initialize()
    const row = await this.db.prepare("SELECT body FROM github_grants WHERE nonce = ? AND expires > ?").bind(nonce, Date.now()).first<{ body: string }>()
    if (!row) throw new SourceRefused("GitHub connection expired. Start again.", 403)
    const value = record(JSON.parse(row.body))
    if (value.person !== person) throw new SourceRefused("This GitHub connection belongs to another session.", 403)
    return { ...sourceTarget(value), org: string(value.org), project: string(value.project), person, expires: Number(value.expires), epoch: string(value.epoch) }
  }
  async request(token: string, path: string, method = "GET", body?: unknown): Promise<unknown> {
    const response = await fetch((this.setup.api ?? "https://api.github.com") + path, {
      method, redirect: "error", signal: AbortSignal.timeout(20_000),
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "slop.tech", "x-github-api-version": "2022-11-28", "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!response.ok) {
      const Failure = response.status < 500 ? GitHubRejected : SourceRefused
      throw new Failure(`GitHub refused access (${response.status}). Check installation access and branch rules.`, response.status === 401 || response.status === 403 ? 403 : 502)
    }
    return response.status === 204 ? undefined : response.json()
  }
  async assertion(): Promise<string> {
    const bytes = Uint8Array.from(atob(this.setup.privateKey.replace(/-----[^-]+-----|\s/g, "")), c => c.charCodeAt(0))
    const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }
    const key = await crypto.subtle.importKey("pkcs8", bytes, algorithm, false, ["sign"])
    const now = Math.floor(Date.now() / 1000)
    const message = encode({ alg: "RS256", typ: "JWT" }) + "." + encode({ iss: this.setup.appId, iat: now - 60, exp: now + 540 })
    const signature = new Uint8Array(await crypto.subtle.sign(algorithm, key, utf8.encode(message)))
    return message + "." + btoa(String.fromCharCode(...signature)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_")
  }
  private async assertCurrent(binding: GitHubBinding) {
    const current = await this.binding(binding)
    if (!current?.active || current.suspended || current.epoch !== binding.epoch || current.repository !== binding.repository || current.installation !== binding.installation) throw new SourceRefused("GitHub connection was revoked.", 403)
  }
  async token(binding: GitHubBinding, actions = false): Promise<string> {
    await this.assertCurrent(binding)
    const token = await this.issueToken(binding, actions)
    await this.assertCurrent(binding)
    return token
  }
  async issueToken(binding: GitHubBinding, actions = false): Promise<string> {
    return (await this.issueAccess(binding, actions)).token
  }
  async issueAccess(binding: GitHubBinding, actions: boolean): Promise<Token> {
    const raw = record(await this.request(await this.assertion(), `/app/installations/${binding.installation}/access_tokens`, "POST", {
      repository_ids: [binding.repository], permissions: actions ? { contents: "read", actions: "write" } : { contents: "write", workflows: "write" },
    }))
    const result: Token = { token: string(raw.token), expires_at: string(raw.expires_at) }
    if (Date.parse(result.expires_at) <= Date.now() || !Number.isFinite(Date.parse(result.expires_at))) throw new SourceRefused("Installation token expired.", 403)
    const repo = privateRepository(await this.request(result.token, "/repos/" + binding.repo))
    if (repo.id !== binding.repository || !sameRepo(repo.full_name, binding.repo)) throw new SourceRefused("Repository identity changed.", 403)
    return result
  }
  async connect(nonce: string, person: string, code: string): Promise<GitHubBinding> {
    const grant = await this.grant(nonce, person)
    const consumed = await this.db.prepare("DELETE FROM github_grants WHERE nonce = ? RETURNING nonce").bind(nonce).first()
    if (!consumed) throw new SourceRefused("GitHub connection was already used.", 403)
    const response = await fetch((this.setup.oauth ?? "https://github.com") + "/login/oauth/access_token", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(20_000), headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ client_id: this.setup.clientId, client_secret: this.setup.clientSecret, code, redirect_uri: this.setup.origin + "/api/v1/source/callback" }),
    })
    if (!response.ok) throw new SourceRefused("GitHub could not verify this connection.", 403)
    const userToken = string(record(await response.json()).access_token)
    const repo = privateRepository(await this.request(userToken, "/repos/" + grant.repo))
    if (!repo.permissions?.admin || !sameRepo(repo.full_name, grant.repo)) throw new SourceRefused("Connect a repository you administer.", 403)
    const installation = integer(record(await this.request(await this.assertion(), `/repos/${grant.repo}/installation`)).id)
    let selected = false
    for (let page = 1; page <= 100 && !selected; page++) {
      const listed = record(await this.request(userToken, `/user/installations/${installation}/repositories?per_page=100&page=${page}`))
      if (!Array.isArray(listed.repositories)) throw new SourceRefused("Invalid installation repositories.", 502)
      selected = listed.repositories.map(repository).some(r => r.id === repo.id)
      if (listed.repositories.length < 100) break
    }
    if (!selected) throw new SourceRefused("This installation has not granted this user access to the repository. Select it in the GitHub App installation.", 403)
    const prior = await this.binding(grant)
    if (prior && (prior.repository !== repo.id || prior.installation !== installation || prior.branch !== grant.branch || (prior.workflow !== "" && prior.workflow !== grant.workflow))) throw new SourceRefused("The repository binding cannot be replaced.")
    const kept = prior ? { ...prior, workflow: grant.workflow } : {
      org: grant.org, project: grant.project, installation, repository: repo.id, repo: repo.full_name,
      branch: grant.branch, workflow: grant.workflow, workflow_id: 0, head: "", active: 0,
    }
    const token = await this.issueToken(kept, grant.workflow !== "")
    const workflow = grant.workflow === "" ? undefined : record(await this.request(token, `/repos/${kept.repo}/actions/workflows/${kept.workflow}`))
    const workflowId = workflow === undefined ? 0 : integer(workflow.id)
    if (workflow && (workflow.path !== ".github/workflows/" + kept.workflow || workflow.state !== "active")) throw new SourceRefused("The workflow is not active.")
    if (kept.workflow_id !== 0 && kept.workflow_id !== workflowId) throw new SourceRefused("The bound workflow was replaced.")
    const epoch = crypto.randomUUID()
    const identity = keyOf(grant)
    const matches = "coalesce((SELECT epoch FROM github_native_epochs WHERE org = ? AND project = ?), '') = ?"
    const now = Date.now()
    const [saved] = await this.db.batch<GitHubBinding>([
      this.db.prepare("INSERT INTO github_bindings (org, project, installation, repository, repo, branch, workflow, workflow_id, active) " +
        "SELECT ?, ?, ?, ?, ?, ?, ?, ?, 1 WHERE " + matches + " AND ? > ? " +
        "ON CONFLICT(org, project) DO UPDATE SET active = 1, workflow = excluded.workflow, workflow_id = excluded.workflow_id RETURNING *")
        .bind(...identity, installation, repo.id, repo.full_name, grant.branch, grant.workflow, workflowId, ...identity, grant.epoch, grant.expires, now),
      this.db.prepare("INSERT OR REPLACE INTO github_native_epochs (org,project,epoch) SELECT ?,?,? WHERE " + matches + " AND ? > ?")
        .bind(...identity, epoch, ...identity, grant.epoch, grant.expires, now),
      this.db.prepare("DELETE FROM github_suspended WHERE org = ? AND project = ? AND " + matches).bind(...identity, ...identity, epoch),
    ])
    const result = saved?.results[0]
    if (!result) throw new SourceRefused("Connection changed or expired during authorization. Start again.", 403)
    return { ...result, suspended: 0, epoch }
  }
  remote(binding: GitHubBinding, token: string): GitRemote {
    return { remote: (this.setup.git ?? "https://github.com") + "/" + binding.repo + ".git", authorization: "Basic " + btoa("x-access-token:" + token) }
  }
  async sync(project: ProjectSource): Promise<GitHubBinding> {
    const binding = await this.binding(project)
    if (!binding?.active) throw new SourceRefused("Connect GitHub first.", 403)
    const token = await this.token(binding)
    const github = this.remote(binding, token)
    const internal = await this.setup.openInternal(project)
    const internalRef = "refs/heads/main"
    const githubRef = "refs/heads/" + binding.branch
    const [local, remote] = await Promise.all([advertisedHead(internal, internalRef), advertisedHead(github, githubRef)])
    if (local === "" && remote === "") throw new SourceRefused("Both repositories are empty. Create the first commit before syncing.")
    let head = remote
    if (local !== remote) {
      if (local !== binding.head && remote !== binding.head) throw new SourceRefused("Both repositories changed. Your work is preserved on both sides. Merge the histories before syncing.")
      if (remote !== binding.head) {
        if (local !== "") {
          const compared = record(await this.request(token, `/repos/${binding.repo}/compare/${local}...${remote}`))
          if (compared.status !== "ahead") throw new SourceRefused("GitHub history was rewritten. Internal work is preserved; merge before syncing.")
        }
        await this.token(binding)
        await transferCommit(github, internal, remote, internalRef, local, () => this.assertCurrent(binding))
      } else {
        const candidate = `refs/heads/slop-sync/${binding.project}/${local}`
        if ((await advertisedHead(github, candidate)) !== local) await transferCommit(internal, github, local, candidate, "", () => this.assertCurrent(binding))
        await this.token(binding)
        const actual = await advertisedHead(github, githubRef)
        if (actual !== remote) throw new SourceRefused("GitHub changed while syncing. Your commit is preserved on its slop-sync branch.")
        await this.assertCurrent(binding)
        const result = record(await this.request(token, `/repos/${binding.repo}/git/refs${remote === "" ? "" : "/heads/" + binding.branch}`, remote === "" ? "POST" : "PATCH",
          remote === "" ? { ref: githubRef, sha: local } : { sha: local, force: false }))
        const ref: Ref = { object: { sha: commit(record(result.object).sha) } }
        if (ref.object.sha !== local) throw new SourceRefused("GitHub did not confirm this revision.", 502)
        head = local
      }
    }
    const saved = await this.db.prepare("UPDATE github_bindings SET head = ? WHERE org = ? AND project = ? AND active = 1 AND head = ? AND coalesce((SELECT epoch FROM github_native_epochs WHERE org = ? AND project = ?), '') = ? RETURNING head")
      .bind(head, ...keyOf(binding), binding.head, ...keyOf(binding), binding.epoch ?? "").first()
    if (!saved) {
      const current = await this.binding(project)
      if (!current?.active || current.epoch !== binding.epoch || current.head !== head) throw new SourceRefused("Connection changed during sync. Refresh before continuing.")
    }
    return { ...binding, head }
  }
  async disconnect(project: ProjectSource): Promise<void> {
    const binding = await this.binding(project)
    if (!binding) return
    if (binding.active) await this.sync(project)
    await this.revoke(project)
  }
  async revoke(project: ProjectSource): Promise<void> {
    await this.initialize()
    await this.db.batch([
      this.db.prepare("UPDATE github_bindings SET active = 0 WHERE org = ? AND project = ?").bind(...keyOf(project)),
      this.db.prepare("INSERT OR REPLACE INTO github_native_epochs (org,project,epoch) VALUES (?,?,?)").bind(...keyOf(project), crypto.randomUUID()),
      this.db.prepare("DELETE FROM github_suspended WHERE org = ? AND project = ?").bind(...keyOf(project)),
    ])
  }
  private async suspend(installation: number, repository?: number) {
    const params = [installation, repository ?? null, repository ?? null]
    const where = " WHERE installation = ? AND (? IS NULL OR repository = ?) AND active = 1"
    await this.db.batch([
      this.db.prepare("INSERT OR IGNORE INTO github_suspended SELECT org, project FROM github_bindings" + where + " AND workflow != ''").bind(...params),
      this.db.prepare("INSERT OR REPLACE INTO github_native_epochs SELECT org, project, ? FROM github_bindings" + where).bind(crypto.randomUUID(), ...params),
      this.db.prepare("UPDATE github_bindings SET active = 0" + where).bind(...params),
    ])
  }
  async webhook(headers: Headers, body: Uint8Array): Promise<void> {
    if (!this.setup.webhookSecret || body.length > 2 * 1024 * 1024) throw new SourceRefused("Invalid webhook.", 401)
    const signature = headers.get("x-hub-signature-256") ?? ""
    if (!/^sha256=[0-9a-f]{64}$/.test(signature)) throw new SourceRefused("Unsigned webhook.", 401)
    const key = await crypto.subtle.importKey("raw", utf8.encode(this.setup.webhookSecret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"])
    const bytes = Uint8Array.from(signature.slice(7).match(/../g) ?? [], h => parseInt(h, 16))
    if (!(await crypto.subtle.verify("HMAC", key, bytes, new Uint8Array(body)))) throw new SourceRefused("Unsigned webhook.", 401)
    const event = headers.get("x-github-event")
    const payload = record(JSON.parse(decode.decode(body)))
    await this.initialize()
    if (event === "ping") return
    const installation = integer(record(payload.installation).id)
    if (event === "installation" && (payload.action === "deleted" || payload.action === "suspend")) {
      await this.suspend(installation)
      return
    }
    if (event === "installation_repositories" && payload.action === "removed") {
      if (!Array.isArray(payload.repositories_removed)) throw new SourceRefused("Invalid revocation.", 400)
      for (const repo of payload.repositories_removed.map(repository)) await this.suspend(installation, repo.id)
      return
    }
    if (event !== "push") return
    const repo = repository(payload.repository)
    const ref = string(payload.ref)
    const rows = await this.db.prepare("SELECT * FROM github_bindings WHERE installation = ? AND repository = ? AND active = 1").bind(installation, repo.id).all<GitHubBinding>()
    for (const binding of rows.results) {
      if (!sameRepo(binding.repo, repo.full_name) || ref !== "refs/heads/" + binding.branch) continue
      if (payload.deleted === true) throw new SourceRefused("GitHub deleted the authoritative branch. Internal work remains intact.")
      await this.processPush(binding, commit(payload.after))
    }
  }
  async processPush(project: ProjectSource, expectedHead: string | undefined): Promise<boolean> {
    const selected = await this.binding(project)
    if (selected?.suspended) throw new SourceRefused("The GitHub installation no longer has access. Reconnect or return to internal source.")
    if (!selected?.active) return false
    if (expectedHead === undefined && selected.workflow) return true
    const binding = await this.sync(project)
    if (!binding.workflow) return false
    if (binding.head !== expectedHead) return true
    const keys = [...keyOf(binding), binding.repository, binding.workflow_id, binding.head]
    const where = " WHERE org = ? AND project = ? AND repository = ? AND workflow = ? AND head = ?"
    const dispatched = await this.db.prepare("SELECT sent FROM github_dispatches" + where).bind(...keys).first<{ sent: number }>()
    if (dispatched?.sent) return true
    const context = await this.workflow(binding)
    const visible = await this.runs(context, false)
    if (visible.length > 0) return true
    if (dispatched) throw new SourceRefused("GitHub has not confirmed this dispatch. Review the workflow before running it manually.")
    const claimed = await this.db.prepare("INSERT INTO github_dispatches(org, project, repository, workflow, head) SELECT org, project, repository, workflow_id, head FROM github_bindings WHERE org = ? AND project = ? AND repository = ? AND workflow_id = ? AND head = ? AND active = 1 ON CONFLICT DO NOTHING RETURNING head")
      .bind(...keys).first()
    if (!claimed) {
      const active = await this.binding(project)
      if (!active?.active || active.head !== binding.head) throw new SourceRefused("GitHub changed before dispatch. Refresh the revision.")
      return true
    }
    let submitting = false
    try {
      await this.dispatch(context, () => { submitting = true })
      await this.db.prepare("UPDATE github_dispatches SET sent = 1" + where).bind(...keys).run()
    } catch (error) {
      if (!submitting || error instanceof GitHubRejected) await this.db.prepare("DELETE FROM github_dispatches" + where + " AND sent = 0").bind(...keys).run()
      throw error
    }
    return true
  }
  async artifact(project: ProjectSource, runId: number, artifactId: number): Promise<Uint8Array> {
    const current = await this.actions(project)
    const run = current.runs.find(item => item.id === runId)
    const artifact = run?.artifacts.find(item => item.id === artifactId)
    if (!artifact?.digest) throw new SourceRefused("This artifact is not from the successful current revision.", 403)
    const token = await this.token(current.binding, true)
    const response = await fetch((this.setup.api ?? "https://api.github.com") + `/repos/${current.binding.repo}/actions/artifacts/${artifact.id}/zip`, {
      redirect: "manual", signal: AbortSignal.timeout(20_000), headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "slop.tech", "x-github-api-version": "2022-11-28" },
    })
    if (response.status !== 302) throw new SourceRefused("GitHub did not authorize this artifact download.", 502)
    const location = response.headers.get("location")
    if (!location) throw new SourceRefused("GitHub did not provide the artifact.", 502)
    const url = new URL(location)
    const twin = this.setup.api && /^http:\/\/(?:localhost|127\.0\.0\.1):[0-9]+\/github$/.test(this.setup.api) &&
      url.origin === new URL(this.setup.api).origin && url.pathname.startsWith("/github/downloads/")
    if (url.username || url.password || (!twin && (url.protocol !== "https:" || url.port ||
      ![".blob.core.windows.net", ".actions.githubusercontent.com"].some(suffix => url.hostname.endsWith(suffix))))) throw new SourceRefused("GitHub returned an unexpected artifact host.", 502)
    const bytes = await bounded(await fetch(url, { redirect: "error", signal: AbortSignal.timeout(60_000) }))
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes)))
    const actual = "sha256:" + Array.from(digest, b => b.toString(16).padStart(2, "0")).join("")
    if (actual !== artifact.digest || bytes.length !== artifact.size_in_bytes) throw new SourceRefused("Artifact checksum or size did not match GitHub's receipt.", 502)
    await this.token(current.binding, true)
    return bytes
  }
  async actions(project: ProjectSource, dispatch = false): Promise<{ binding: GitHubBinding; runs: ReadonlyArray<WorkflowRun & { artifacts: ReadonlyArray<Artifact> }>; credits: 0 }> {
    const binding = await this.sync(project)
    const context = await this.workflow(binding)
    if (dispatch) await this.dispatch(context)
    return { binding, runs: await this.runs(context, true), credits: 0 }
  }
  private async workflow(binding: GitHubBinding): Promise<WorkflowContext> {
    if (!binding.workflow) throw new SourceRefused("No GitHub Actions workflow is bound to this project.")
    const token = await this.token(binding, true)
    const base = `/repos/${binding.repo}/actions`
    const workflow = record(await this.request(token, base + "/workflows/" + binding.workflow))
    const workflowId = integer(workflow.id)
    if (workflowId !== binding.workflow_id || workflow.path !== ".github/workflows/" + binding.workflow || workflow.state !== "active") throw new SourceRefused("The selected workflow is not active.")
    return { binding, token, base, workflowId }
  }
  private async dispatch({ binding, token, base, workflowId }: WorkflowContext, submitting?: () => void) {
    const immutable = "slop-ci/" + binding.head
    const ref = "refs/heads/" + immutable
    const github = this.remote(binding, token)
    const existing = await advertisedHead(github, ref)
    if (existing !== "" && existing !== binding.head) throw new SourceRefused("The CI revision branch was changed.")
    if (existing === "") {
      const writer = await this.token(binding)
      await this.request(writer, `/repos/${binding.repo}/git/refs`, "POST", { ref, sha: binding.head })
    }
    const current = await this.binding(binding)
    if (!current?.active || current.head !== binding.head || current.workflow_id !== workflowId ||
        await advertisedHead(github, ref) !== binding.head ||
        await advertisedHead(github, "refs/heads/" + binding.branch) !== binding.head ||
        await advertisedHead(await this.setup.openInternal(binding), "refs/heads/main") !== binding.head) {
      throw new SourceRefused("The selected revision changed before dispatch.")
    }
    await this.assertCurrent(binding)
    submitting?.()
    await this.request(token, base + "/workflows/" + workflowId + "/dispatches", "POST", { ref: immutable })
  }
  private async runs({ binding, token, base, workflowId }: WorkflowContext, includeArtifacts: boolean) {
    const listed = record(await this.request(token, base + "/workflows/" + workflowId + "/runs?" + new URLSearchParams({ head_sha: binding.head, per_page: "100" }).toString()))
    if (!Array.isArray(listed.workflow_runs)) throw new SourceRefused("Invalid workflow results.", 502)
    const runs: Array<WorkflowRun & { artifacts: Artifact[] }> = []
    for (const raw of listed.workflow_runs) {
      const r = record(raw)
      const run: WorkflowRun = {
        id: integer(r.id), workflow_id: integer(r.workflow_id), head_sha: commit(r.head_sha), head_branch: string(r.head_branch),
        status: string(r.status), conclusion: r.conclusion === null ? null : string(r.conclusion), event: string(r.event), run_attempt: integer(r.run_attempt), run_started_at: string(r.run_started_at),
        repository: repository(r.repository), head_repository: repository(r.head_repository), html_url: string(r.html_url),
      }
      if (r.path !== ".github/workflows/" + binding.workflow || !sameRepo(run.repository.full_name, binding.repo) ||
          !sameRepo(run.head_repository.full_name, binding.repo) || run.repository.id !== binding.repository || run.head_repository.id !== binding.repository || run.head_sha !== binding.head || run.workflow_id !== workflowId ||
          ![binding.branch, "slop-ci/" + binding.head].includes(run.head_branch) || !["push", "workflow_dispatch"].includes(run.event)) continue
      const artifacts: Artifact[] = []
      if (includeArtifacts && run.status === "completed" && run.conclusion === "success") {
        const result = record(await this.request(token, base + "/runs/" + run.id + "/artifacts?per_page=100"))
        if (!Array.isArray(result.artifacts)) throw new SourceRefused("Invalid artifacts.", 502)
        for (const value of result.artifacts) {
          const a = record(value)
          const proof = record(a.workflow_run)
          const artifact: Artifact = { id: integer(a.id), name: string(a.name), size_in_bytes: integer(a.size_in_bytes), expired: a.expired !== false,
            digest: a.digest === null || a.digest === undefined ? null : string(a.digest), created_at: string(a.created_at), workflow_run: { id: integer(proof.id), head_sha: commit(proof.head_sha) } }
          if (!artifact.expired && Date.parse(artifact.created_at) >= Date.parse(run.run_started_at) && artifact.workflow_run?.id === run.id && artifact.workflow_run.head_sha === binding.head && /^sha256:[0-9a-f]{64}$/.test(artifact.digest ?? "")) artifacts.push(artifact)
        }
      }
      runs.push({ ...run, html_url: `https://github.com/${binding.repo}/actions/runs/${run.id}`, artifacts })
    }
    return runs
  }
}
