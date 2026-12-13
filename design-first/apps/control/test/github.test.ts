// spec/projects/index.md, "Story: Use GitHub as the source of truth"
import assert from "node:assert/strict"
import { nativeGitHub } from "../src/native-github.platform.ts"
import { afterAll as after, beforeAll as before, it } from "@effect/vitest"
import { spawn, execFileSync } from "node:child_process"
import { memoryD1 } from "./d1.ts"
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createHash, createHmac, generateKeyPairSync, verify } from "node:crypto"
import { GitHubSource, advertisedHead, type GitHubBinding } from "../src/github.platform.ts"

const directory = mkdtempSync(join(tmpdir(), "slop-source-test-"))
const database = memoryD1()
const { db } = database
const git = (...args: string[]) => execFileSync("git", args, { cwd: directory, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim()
const working = join(directory, "working")
const internal = join(directory, "internal.git")
const external = join(directory, "owner", "repo.git")
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 })
const secret = "local-test-webhook"
let origin = ""
let service: GitHubSource
let userAdmin = true
let userSelected = true
let accessAllowed = true
let protectedSigning = true
let privateRepo = true
let dispatches = 0
let raceInternal = ""
let runs: unknown[] = []
let artifacts: unknown[] = []
const artifactBytes = Buffer.from("PK\x03\x04verified-artifact")
let artifactDownload = artifactBytes
let artifactHost = "https://results.blob.core.windows.net/artifact.zip?signature=test"
const minted: unknown[] = []
let serverError: unknown
const project = { org: "org-test", project: "project-test" }
const target = { repo: "owner/repo", branch: "main", workflow: "ci.yml" }
const repo = { id: 91, full_name: "owner/repo" }
const originalFetch = globalThis.fetch
const reply = (status: number, value: unknown) => new Response(status === 204 ? null : JSON.stringify(value), { status, headers: { "content-type": "application/json" } })
async function handle(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const body = Buffer.from(await request.arrayBuffer())
  if (url.hostname === "results.blob.core.windows.net") {
    assert.equal(request.headers.get("authorization"), null)
    return new Response(artifactDownload)
  }
  if (url.pathname.startsWith("/git/")) {
    if (raceInternal && url.pathname === "/git/internal.git/git-receive-pack") {
      git("--git-dir=" + internal, "update-ref", "refs/heads/main", raceInternal)
      raceInternal = ""
    }
    return new Promise((resolve, reject) => {
      const backend = spawn("git", ["http-backend"], { env: { ...process.env, GIT_PROJECT_ROOT: directory, GIT_HTTP_EXPORT_ALL: "1", PATH_INFO: url.pathname.slice(4), QUERY_STRING: url.search.slice(1), REQUEST_METHOD: request.method, CONTENT_TYPE: request.headers.get("content-type") ?? "", CONTENT_LENGTH: String(body.length), REMOTE_USER: "test" } })
      const chunks: Buffer[] = []
      backend.on("error", reject)
      backend.stdout.on("data", (chunk: Uint8Array) => chunks.push(Buffer.from(chunk)))
      backend.stderr.resume()
      backend.on("close", code => {
        if (code) { reject(new Error("git http-backend failed")); return }
        const data = Buffer.concat(chunks)
        const split = data.indexOf("\r\n\r\n")
        const headers = new Headers()
        let status = 200
        for (const header of data.subarray(0, split).toString().split("\r\n")) {
          const at = header.indexOf(":")
          if (at < 0) continue
          if (header.slice(0, at).toLowerCase() === "status") status = parseInt(header.slice(at + 1).trim(), 10)
          else headers.set(header.slice(0, at), header.slice(at + 1).trim())
        }
        resolve(new Response(data.subarray(split + 4), { status, headers }))
      })
      backend.stdin.end(body)
    })
  }
  const payload = body.length ? JSON.parse(body.toString()) as Record<string, unknown> : {}
  if (url.pathname === "/login/oauth/access_token") { return reply(200, { access_token: "user-access" }) }
  const bearer = request.headers.get("authorization")?.replace("Bearer ", "") ?? ""
  if (url.pathname === "/app") return reply(200, { id: 123, slug: "slop-tech" })
  if (url.pathname === "/repos/owner/repo/installation") return reply(200, { id: 77 })
  if (url.pathname === "/app/installations/77/access_tokens") {
    const [head, claim, signature] = bearer.split(".")
    assert.ok(verify("RSA-SHA256", Buffer.from(head + "." + claim), keys.publicKey, Buffer.from(signature ?? "", "base64url")))
    assert.deepEqual(payload.repository_ids, [91])
    minted.push(payload)
    return reply(accessAllowed ? 201 : 403, { token: "installation-access", expires_at: new Date(Date.now() + 3600_000).toISOString() })
  }
  if (url.pathname === "/repos/owner/repo") { return reply(200, { ...repo, private: privateRepo, default_branch: "main", permissions: { admin: userAdmin } }) }
  if (url.pathname === "/user/installations/77/repositories") { return reply(200, { repositories: userSelected ? [repo] : [] }) }
  if (bearer !== "installation-access") { return reply(401, {}) }
  if (url.pathname.startsWith("/repos/owner/repo/compare/")) {
    const [base, head] = url.pathname.split("/").at(-1)!.split("...")
    let ahead: boolean
    try { git("--git-dir=" + external, "merge-base", "--is-ancestor", base, head); ahead = true } catch { ahead = false }
    return reply(200, { status: ahead ? "ahead" : "diverged" })
  }
  if (url.pathname === "/repos/owner/repo/git/refs" || url.pathname.startsWith("/repos/owner/repo/git/refs/heads/")) {
    const ref = request.method === "POST" ? String(payload.ref) : "refs/heads/" + url.pathname.split("/heads/")[1]
    const head = String(payload.sha)
    let current: string
    try { current = git("--git-dir=" + external, "rev-parse", "--verify", ref) } catch { current = "" }
    if (request.method === "POST" && current) { return reply(422, {}) }
    if (request.method === "PATCH" && current) {
      assert.equal(payload.force, false)
      try { git("--git-dir=" + external, "merge-base", "--is-ancestor", current, head) } catch { return reply(422, {}) }
    }
    git("--git-dir=" + external, "update-ref", ref, head, current || "0".repeat(40))
    return reply(200, { object: { sha: head } })
  }
  if (url.pathname === "/repos/owner/repo/environments/release") {
    return reply(200, { protection_rules: protectedSigning ? [{ type: "required_reviewers" }] : [] })
  }
  if (url.pathname === "/repos/owner/repo/contents/.slop/native/publisher.json") {
    assert.equal(url.searchParams.get("ref"), "main")
    return reply(200, { encoding: "base64", content: Buffer.from(JSON.stringify({
      environment: "release", publisherKey: Buffer.alloc(32, 15).toString("base64"),
    })).toString("base64") })
  }
  if (url.pathname.endsWith("/workflows/slop-native.yml")) return reply(200, { id: 13, path: ".github/workflows/slop-native.yml", state: "active" })
  if (url.pathname.endsWith("/workflows/12")) return reply(200, { id: 12, path: ".github/workflows/ci.yml", state: "active" })
  if (url.pathname === "/repos/owner/repo/actions/workflows/ci.yml") { return reply(200, { id: 12, path: ".github/workflows/ci.yml", state: "active" }) }
  if (url.pathname.endsWith("/workflows/12/dispatches")) { dispatches++; assert.match(String(payload.ref), /^slop-ci\/[0-9a-f]{40}$/); return reply(204, {}) }
  if (url.pathname.endsWith("/workflows/12/runs")) { return reply(200, { workflow_runs: runs }) }
  if (url.pathname.endsWith("/artifacts/51/zip")) return new Response(null, { status: 302, headers: { location: artifactHost } })
  if (url.pathname.endsWith("/artifacts")) { return reply(200, { artifacts }) }
  return reply(404, { path: url.pathname })
}
const createCommit = (name: string) => {
  writeFileSync(join(working, "app.txt"), name)
  git("-C", working, "add", ".")
  git("-C", working, "commit", "-m", name)
  return git("-C", working, "rev-parse", "HEAD")
}
const signed = (payload: unknown, event = "push") => {
  const body = Buffer.from(JSON.stringify(payload))
  const headers = new Headers({ "x-github-event": event, "x-hub-signature-256": "sha256=" + createHmac("sha256", secret).update(body).digest("hex") })
  return { body, headers }
}
const authorize = async () => {
  const url = new URL(await service.begin(project, "person-a", target))
  return service.connect(url.searchParams.get("state")!, "person-a", "valid-code")
}
before(() => {
  mkdirSync(join(directory, "owner"))
  git("init", "--bare", internal)
  git("init", "--bare", external)
  git("--git-dir=" + internal, "config", "http.receivepack", "true")
  git("--git-dir=" + external, "config", "http.receivepack", "true")
  git("init", "-b", "main", working)
  git("-C", working, "config", "user.email", "test@example.invalid")
  git("-C", working, "config", "user.name", "Test")
  origin = "https://github.test"
  globalThis.fetch = async (input, init) => {
    try { return await handle(new Request(input, init)) }
    catch (error) { serverError = error; throw error }
  }
  service = new GitHubSource(db, { appId: "123", privateKey: keys.privateKey.export({ format: "pem", type: "pkcs8" }).toString(), clientId: "client", clientSecret: "secret", webhookSecret: secret, origin,
    api: origin, oauth: origin, git: origin + "/git", openInternal: () => Promise.resolve({ remote: origin + "/git/internal.git", authorization: "Basic test" }),
  })
})
after(() => { globalThis.fetch = originalFetch; database.close(); rmSync(directory, { recursive: true, force: true }); assert.equal(serverError, undefined) })

it('App authorization is bound to the person, project, installation and immutable repository (spec/projects/index.md, "Story: Use GitHub as the source of truth")', async () => {
  assert.equal((await service.info(project)).installUrl, "https://github.com/apps/slop-tech/installations/new")
  const url = new URL(await service.begin(project, "person-a", target))
  const state = url.searchParams.get("state")!
  await assert.rejects(service.connect(state, "person-b", "code"), /another session/)
  userAdmin = false
  await assert.rejects(service.connect(state, "person-a", "code"), /administer/)
  userAdmin = true
  await assert.rejects(service.connect(state, "person-a", "code"), /expired/)
  userSelected = false
  await assert.rejects(authorize(), /installation/)
  userSelected = true
  privateRepo = false
  await assert.rejects(authorize(), /private GitHub repository/)
  privateRepo = true
  const typo = new URL(await service.begin(project, "person-a", { ...target, workflow: "misspelled.yml" })).searchParams.get("state")!
  await assert.rejects(service.connect(typo, "person-a", "code"), /404/)
  assert.equal(await service.binding(project), undefined)
  const sourceOnly = new URL(await service.begin(project, "person-a", { repo: target.repo, branch: target.branch }))
  const first = await service.connect(sourceOnly.searchParams.get("state")!, "person-a", "code")
  assert.equal(first.workflow_id, 0)
  assert.equal(first.workflow, "")
  const connected = await authorize()
  assert.equal(connected.workflow, "ci.yml")
  assert.equal(connected.workflow_id, 12)
  await assert.rejects(service.begin(project, "person-a", { ...target, workflow: "other.yml" }), /permanently bound/)
  await assert.rejects(service.token(first), /revoked/)
  assert.equal(connected.repository, 91)
  assert.equal(connected.head, "")
  await assert.rejects(service.begin(project, "person-a", { ...target, repo: "other/repo" }), /permanently bound/)
  assert.ok(minted.length > 0)
  const expired = new URL(await service.begin(project, "person-a", target)).searchParams.get("state")!
  database.raw.prepare("UPDATE github_grants SET expires = 0 WHERE nonce = ?").run(expired)
  await assert.rejects(service.connect(expired, "person-a", "code"), /expired/)
  await assert.rejects(service.begin(project, "person-a", { ...target, branch: "../main" }), /Choose/)
})
it('export transfers real Git objects and exact SHA, then imports a signed GitHub push (spec/projects/index.md, "Story: Use GitHub as the source of truth")', async () => {
  const first = createCommit("first")
  git("-C", working, "push", internal, "HEAD:main")
  assert.equal((await service.sync(project)).head, first)
  assert.equal(git("--git-dir=" + external, "show", "main:app.txt"), "first")
  const second = createCommit("github edit")
  git("-C", working, "push", external, "HEAD:main")
  const event = signed({ installation: { id: 77 }, repository: repo, ref: "refs/heads/main", after: first })
  await service.webhook(event.headers, event.body)
  assert.equal(git("--git-dir=" + internal, "rev-parse", "main"), second)
  await service.webhook(event.headers, event.body)
  assert.equal((await service.binding(project))?.head, second)
  const forged = new Headers(event.headers); forged.set("x-hub-signature-256", "sha256=" + "0".repeat(64))
  await assert.rejects(service.webhook(forged, event.body), /Unsigned/)
})
it('concurrent histories and rewritten GitHub history preserve both repositories (spec/projects/index.md, "Story: Use GitHub as the source of truth")', async () => {
  const base = git("-C", working, "rev-parse", "HEAD")
  const local = createCommit("internal edit")
  git("-C", working, "push", internal, "HEAD:main")
  git("-C", working, "reset", "--hard", base)
  const remote = createCommit("external edit")
  git("-C", working, "push", external, "HEAD:main")
  await assert.rejects(service.sync(project), /Both repositories changed/)
  assert.equal(git("--git-dir=" + internal, "rev-parse", "main"), local)
  assert.equal(git("--git-dir=" + external, "rev-parse", "main"), remote)
  git("-C", working, "fetch", internal, "main")
  git("-C", working, "merge", "-s", "ours", "--no-edit", "FETCH_HEAD")
  const merged = git("-C", working, "rev-parse", "HEAD")
  git("-C", working, "push", internal, "HEAD:main")
  git("-C", working, "push", external, "HEAD:main")
  assert.equal((await service.sync(project)).head, merged)
  git("--git-dir=" + external, "update-ref", "refs/heads/main", base)
  await assert.rejects(service.sync(project), /rewritten/)
  assert.equal(git("--git-dir=" + internal, "rev-parse", "main"), merged)
  git("--git-dir=" + external, "update-ref", "refs/heads/main", merged)
})
it('a write racing an inbound sync fails the Git lease without advancing the durable base (spec/projects/index.md, "Story: Use GitHub as the source of truth")', async () => {
  const base = git("-C", working, "rev-parse", "HEAD")
  const remote = createCommit("incoming github race")
  git("-C", working, "push", external, "HEAD:main")
  git("-C", working, "reset", "--hard", base)
  const local = createCommit("concurrent internal race")
  git("-C", working, "push", internal, "HEAD:refs/heads/race-kept")
  raceInternal = local
  await assert.rejects(service.sync(project), /branch changed during sync/)
  assert.equal((await service.binding(project))?.head, base)
  assert.equal(git("--git-dir=" + internal, "rev-parse", "main"), local)
  assert.equal(git("--git-dir=" + external, "rev-parse", "main"), remote)
  git("-C", working, "fetch", external, "main")
  git("-C", working, "merge", "-s", "ours", "--no-edit", "FETCH_HEAD")
  git("-C", working, "push", internal, "HEAD:main")
  git("-C", working, "push", external, "HEAD:main")
  await service.sync(project)
})
it('Actions dispatch is external, absent or mismatched runs never pass, artifacts match SHA and run (spec/projects/index.md, "Story: Use GitHub as the source of truth")', async () => {
  const binding = await service.binding(project) as GitHubBinding
  const asked = await service.actions(project, true)
  assert.equal(dispatches, 1)
  assert.equal(asked.credits, 0)
  assert.deepEqual(asked.runs, [])
  const run = { id: 400, workflow_id: 12, path: ".github/workflows/ci.yml", head_sha: binding.head, head_branch: "slop-ci/" + binding.head, status: "completed", conclusion: "success", event: "workflow_dispatch", run_attempt: 1, run_started_at: "2026-12-12T00:00:00Z", repository: repo, head_repository: repo, html_url: "https://attacker.invalid" }
  runs = [run, { ...run, id: 401, head_sha: "f".repeat(40) }, { ...run, id: 402, head_repository: { ...repo, id: 92 } }, { ...run, id: 403, event: "pull_request" }, { ...run, id: 404, workflow_id: 13 }, { ...run, id: 405, path: ".github/workflows/other.yml" }]
  const artifact = { id: 51, name: "linux.zip", size_in_bytes: artifactBytes.length, created_at: "2026-12-12T00:01:00Z", expired: false, digest: "sha256:" + createHash("sha256").update(artifactBytes).digest("hex"), workflow_run: { id: 400, head_sha: binding.head } }
  artifacts = [artifact, { ...artifact, id: 52, expired: true }, { ...artifact, id: 53, workflow_run: { id: 400, head_sha: "b".repeat(40) } }, { ...artifact, id: 54, digest: null }, { ...artifact, id: 55, created_at: "2026-12-11T00:00:00Z" }]
  const result = await service.actions(project)
  assert.equal(result.runs.length, 1)
  assert.equal(result.runs[0]?.html_url, "https://github.com/owner/repo/actions/runs/400")
  assert.deepEqual(result.runs[0]?.artifacts.map(item => item.id), [51])
  assert.deepEqual(Buffer.from(await service.artifact(project, 400, 51)), artifactBytes)
  artifactDownload = Buffer.from("tampered")
  await assert.rejects(service.artifact(project, 400, 51), /checksum or size/)
  artifactDownload = artifactBytes
  artifactHost = "https://attacker.invalid/stolen"
  await assert.rejects(service.artifact(project, 400, 51), /unexpected artifact host/)
  artifactHost = "https://results.blob.core.windows.net/artifact.zip?signature=test"
  await assert.rejects(service.artifact(project, 401, 51), /not from/)
  runs = [{ ...run, conclusion: "failure" }]
  assert.deepEqual((await service.actions(project)).runs[0]?.artifacts, [])
  assert.equal(dispatches, 1)
})
it('migration back to internal and signed installation revocation retain source and deny future work (spec/projects/index.md, "Story: Use GitHub as the source of truth"; spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits")', async () => {
  const native = nativeGitHub(new GitHubSource(db, { ...service.setup, api: "https://api.github.com" }), { kind: "unwired", missing: ["R2"] })
  const access = await native.access(project.org, project.project)
  assert.ok(access)
  assert.equal(access.binding.nativeWorkflowId, 13)
  assert.equal(access.binding.environment, "release")
  assert.equal(access.binding.githubCI, true)
  protectedSigning = false
  await assert.rejects(native.access(project.org, project.project, access.binding))
  protectedSigning = true
  privateRepo = false
  await assert.rejects(service.actions(project, true), /private GitHub repository/)
  await assert.rejects(native.access(project.org, project.project, access.binding))
  privateRepo = true
  assert.deepEqual(minted.at(-1), { repository_ids: [91], permissions: { actions: "write", contents: "read" } })
  const before = await service.binding(project)
  assert.ok(before)
  const pending = new URL(await service.begin(project, "person-a", target)).searchParams.get("state")!
  await service.disconnect(project)
  await assert.rejects(service.connect(pending, "person-a", "code"), /expired/)
  await assert.rejects(native.access(project.org, project.project, access.binding))
  assert.equal((await service.binding(project))?.active, 0)
  await assert.rejects(service.actions(project, true), /Connect GitHub/)
  assert.equal(await advertisedHead(await service.setup.openInternal(project), "refs/heads/main"), before?.head)
  await authorize()
  await assert.rejects(service.token(before, true), /revoked/)
  const oldAuthorization = new URL(await service.begin(project, "person-a", target)).searchParams.get("state")!
  const revocation = signed({ action: "suspend", installation: { id: 77 } }, "installation")
  await service.webhook(revocation.headers, revocation.body)
  await assert.rejects(service.connect(oldAuthorization, "person-a", "code"), /expired/)
  assert.equal((await service.binding(project))?.active, 0)
  await assert.rejects(service.sync(project), /Connect GitHub/)
  await authorize()
  accessAllowed = false
  await assert.rejects(service.sync(project), /403/)
  accessAllowed = true
  assert.equal(dispatches, 1)
})
