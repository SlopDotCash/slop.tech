import { repoName } from "./kit.ts"
import type { Endpoints, OrgId, ProjectId } from "./kit.ts"

export interface RepoStore {
  readonly apiUrl: string
  readonly accountId: string
  readonly namespace: string
  readonly token: string
}

export type RepoStoreWiring =
  | { readonly kind: "wired"; readonly store: RepoStore }
  | { readonly kind: "unwired"; readonly missing: ReadonlyArray<string> }

export interface RepoAt {
  readonly org: OrgId
  readonly project: ProjectId
}

export interface OpenedRepo {
  readonly remote: string
  readonly env: Readonly<Record<string, string>>
}

export class RepoRefused extends Error {
  readonly retryable: boolean
  constructor(message: string, retryable: boolean) {
    super(message)
    this.retryable = retryable
  }
}

export const repoStoreSecrets: ReadonlyArray<string> = ["ARTIFACTS_API_TOKEN", "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "ARTIFACTS_NAMESPACE"]

/** @throws {never} */
export function repoStoreOf(secrets: Readonly<Record<string, string>>, endpoints: Endpoints): RepoStoreWiring {
  const token = secrets.ARTIFACTS_API_TOKEN ?? secrets.CLOUDFLARE_API_TOKEN ?? ""
  const accountId = secrets.CLOUDFLARE_ACCOUNT_ID ?? ""
  const namespace = secrets.ARTIFACTS_NAMESPACE ?? ""
  const missing = [
    ...(endpoints.artifacts === "" ? ["VC_ENDPOINTS.artifacts"] : []),
    ...(token === "" ? ["ARTIFACTS_API_TOKEN"] : []),
    ...(accountId === "" ? ["CLOUDFLARE_ACCOUNT_ID"] : []),
    ...(namespace === "" ? ["ARTIFACTS_NAMESPACE"] : []),
  ]
  if (missing.length > 0) return { kind: "unwired", missing }
  return { kind: "wired", store: { apiUrl: endpoints.artifacts.replace(/\/+$/, ""), accountId, namespace, token } }
}

function namespacesUrl(store: RepoStore): string {
  return `${store.apiUrl}/client/v4/accounts/${encodeURIComponent(store.accountId)}/artifacts/namespaces`
}

function reposUrl(store: RepoStore): string {
  return `${namespacesUrl(store)}/${encodeURIComponent(store.namespace)}/repos`
}

function repoUrl(store: RepoStore, repo: RepoAt): string {
  return `${reposUrl(store)}/${encodeURIComponent(repoName(repo))}`
}

function refusedBy(status: number, what: string): RepoRefused {
  return new RepoRefused(`the repository store refused ${what} (${status})`, status >= 500 || status === 408 || status === 429)
}

function sent(store: RepoStore, url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, { ...init, headers: { authorization: `Bearer ${store.token}`, "content-type": "application/json" } })
}

async function asked<T>(store: RepoStore, url: string, what: string, init: RequestInit = {}): Promise<T> {
  const response = await sent(store, url, init)
  if (!response.ok) throw refusedBy(response.status, what)
  const envelope = (await response.json()) as { readonly success?: boolean; readonly result?: T }
  if (envelope.success !== true || envelope.result === undefined) throw refusedBy(response.status, what)
  return envelope.result
}

/** @throws {RepoRefused} */
export async function openRepo(store: RepoStore, repo: RepoAt, scope: "read" | "write"): Promise<OpenedRepo> {
  const url = repoUrl(store, repo)
  const { remote } = await asked<{ readonly remote: string }>(store, url, `reading ${repoName(repo)}`)
  const { plaintext } = await asked<{ readonly plaintext: string }>(store, `${url}/tokens`, `a ${scope} token for ${repoName(repo)}`, {
    method: "POST",
    body: JSON.stringify({ scope, ttl: 600 }),
  })
  return {
    remote,
    env: {
      GIT_TERMINAL_PROMPT: "0",
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "http.extraHeader",
      GIT_CONFIG_VALUE_0: `Authorization: Basic ${btoa(`x:${plaintext}`)}`,
    },
  }
}

/** @throws {RepoRefused} */
export async function readRepoFile(store: RepoStore, repo: RepoAt, ref: string, path: string): Promise<string | undefined> {
  const query = new URLSearchParams({ ref, path })
  const response = await fetch(`${repoUrl(store, repo)}/file?${query.toString()}`, { headers: { authorization: `Bearer ${store.token}` } })
  if (response.status === 404) return undefined
  if (!response.ok) throw refusedBy(response.status, `reading ${path} of ${repoName(repo)}`)
  return await response.text()
}

/** @throws {RepoRefused} */
export async function headOf(store: RepoStore, repo: RepoAt, ref: string): Promise<string | undefined> {
  const query = new URLSearchParams({ ref, limit: "1" })
  const commits = await asked<ReadonlyArray<{ readonly sha?: unknown }>>(store, `${repoUrl(store, repo)}/log?${query.toString()}`, `reading ${ref} of ${repoName(repo)}`)
  const sha = commits[0]?.sha
  return typeof sha === "string" && /^[0-9a-f]{40}$/.test(sha) ? sha : undefined
}

/** @throws {RepoRefused} */
export async function makeRepo(store: RepoStore, repo: RepoAt): Promise<void> {
  const space = await sent(store, namespacesUrl(store), { method: "POST", body: JSON.stringify({ namespace: store.namespace }) })
  await space.body?.cancel()
  if (!space.ok && space.status !== 409) throw refusedBy(space.status, `making the namespace ${store.namespace}`)
  const made = await sent(store, reposUrl(store), { method: "POST", body: JSON.stringify({ name: repoName(repo), description: `slop.tech project ${repoName(repo)}` }) })
  await made.body?.cancel()
  if (!made.ok && made.status !== 409) throw refusedBy(made.status, `making ${repoName(repo)}`)
}

/** @throws {RepoRefused} */
export async function dropRepo(store: RepoStore, repo: RepoAt): Promise<void> {
  const dropped = await sent(store, repoUrl(store, repo), { method: "DELETE" })
  await dropped.body?.cancel()
  if (!dropped.ok && dropped.status !== 404) throw refusedBy(dropped.status, `deleting ${repoName(repo)}`)
}
