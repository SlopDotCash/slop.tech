import { Option, Schema } from "effect"
import type { Endpoints, OrgId, ProjectId, StorageBucket } from "./kit.ts"

const AppFile = Schema.Struct({ path: Schema.String, base64: Schema.String })
export const AppBundle = Schema.Struct({
  files: Schema.Array(AppFile),
  commit: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/))),
  source: Schema.optionalKey(Schema.Array(AppFile)),
})

export type AppFile = typeof AppFile.Type
export type AppBundle = typeof AppBundle.Type

type HttpStore = {
  readonly bucket: string
  readonly token: string
  readonly namespace?: string
}

export type BundleStore = HttpStore | { readonly storage: StorageBucket }

/** @throws {never} */
export function storageReady(endpoints: Endpoints): boolean {
  return endpoints.storage !== undefined || endpoints.r2 !== ""
}

export type BundleStoreWiring =
  | { readonly kind: "wired"; readonly store: BundleStore }
  | { readonly kind: "unwired"; readonly missing: ReadonlyArray<string> }

export interface AppAt {
  readonly org: OrgId
  readonly project: ProjectId
}

export class BundleRefused extends Error {
  readonly retryable: boolean
  constructor(message: string, retryable: boolean) {
    super(message)
    this.retryable = retryable
  }
}

export const bundleStoreSecrets: ReadonlyArray<string> = ["R2_TOKEN", "R2_CACHE_BUCKET", "TWIN_NAMESPACE"]

/** @throws {never} */
export function bundleStoreOf(secrets: Readonly<Record<string, string>>, endpoints: Endpoints): BundleStoreWiring {
  if (endpoints.storage) return { kind: "wired", store: { storage: endpoints.storage } }
  if (endpoints.r2 === "") return { kind: "unwired", missing: ["VC_ENDPOINTS.r2"] }
  const namespace = secrets.TWIN_NAMESPACE ?? ""
  return {
    kind: "wired",
    store: {
      bucket: `${endpoints.r2.replace(/\/+$/, "")}/${encodeURIComponent(secrets.R2_CACHE_BUCKET ?? "vibecloud-cache")}`,
      token: secrets.R2_TOKEN ?? "",
      ...(namespace === "" ? {} : { namespace }),
    },
  }
}

function folderOf(app: AppAt): string {
  return `previews/${encodeURIComponent(app.org)}/${encodeURIComponent(app.project)}/`
}

/** @throws {never} */
export function runBundle(app: AppAt, runKey: string): string {
  return `${folderOf(app)}runs/${runKey === "" ? "~main" : runKey.split("/").map(encodeURIComponent).join("/")}.json`
}

/** @throws {never} */
export function versionBundle(app: AppAt, version: number): string {
  return `${folderOf(app)}versions/${version}.json`
}

function headersOf(store: HttpStore, extra: Readonly<Record<string, string>> = {}): Record<string, string> {
  return {
    ...(store.token === "" ? {} : { authorization: `Bearer ${store.token}` }),
    ...(store.namespace === undefined ? {} : { "x-vibestack-namespace": store.namespace }),
    ...extra,
  }
}

function refusedBy(status: number, what: string): BundleRefused {
  return new BundleRefused(`the app store refused ${what} (${status})`, status === 408 || status === 429 || status >= 500)
}

/** @throws {BundleRefused} */
export async function putBundle(store: BundleStore, key: string, bundle: AppBundle): Promise<void> {
  if ("storage" in store) {
    await store.storage.put(key, JSON.stringify(bundle))
    return
  }
  const response = await fetch(`${store.bucket}/${key}`, { method: "PUT", headers: headersOf(store, { "content-type": "application/json" }), body: JSON.stringify(bundle) })
  if (!response.ok) throw refusedBy(response.status, "keeping the built app")
}

/** @throws {BundleRefused} */
export async function getBundle(store: BundleStore, key: string): Promise<AppBundle | undefined> {
  const response = "storage" in store ? await store.storage.get(key) : await fetch(`${store.bucket}/${key}`, { headers: headersOf(store) })
  if (response === null || ("status" in response && response.status === 404)) return undefined
  if ("ok" in response && !response.ok) throw refusedBy(response.status, "reading the built app")
  const parsed = Schema.decodeUnknownOption(Schema.fromJsonString(AppBundle))(await response.text())
  if (Option.isNone(parsed)) throw new BundleRefused(`the built app at ${key} is not a bundle`, false)
  return parsed.value
}

export async function* storagePages(storage: StorageBucket, prefix: string) {
  let cursor: string | undefined
  do {
    const page = await storage.list({ prefix, cursor })
    yield page.objects.map(({ key }) => key)
    cursor = page.truncated ? page.cursor : undefined
  } while (cursor)
}

export async function storageKeys(storage: StorageBucket, prefix: string) {
  const keys: string[] = []
  for await (const page of storagePages(storage, prefix)) keys.push(...page)
  return keys
}

const listRounds = 50

async function dropUnder(store: BundleStore, prefix: string, keeps: ReadonlySet<string>): Promise<void> {
  if ("storage" in store) {
    for await (const page of storagePages(store.storage, prefix)) {
      const keys = page.filter((key) => !keeps.has(key))
      if (keys.length) await store.storage.delete(keys)
    }
    return
  }
  for (let round = 0; round < listRounds; round++) {
    const listed = await fetch(`${store.bucket}?${new URLSearchParams({ prefix }).toString()}`, { headers: headersOf(store) })
    if (listed.status === 404) return
    if (!listed.ok) throw refusedBy(listed.status, "listing the built app")
    const keys = Array.from((await listed.text()).matchAll(/<Key>([^<]*)<\/Key>/g), (found) => found[1] ?? "").filter((key) => key !== "" && !keeps.has(key))
    if (keys.length === 0) return
    for (const key of keys) await dropBundle(store, key)
  }
  throw new BundleRefused(`the built app under ${prefix} is still listed after ${String(listRounds)} rounds of deleting it`, true)
}

/** @throws {BundleRefused} */
export async function dropBundle(store: BundleStore, key: string): Promise<void> {
  if ("storage" in store) return store.storage.delete(key)
  const dropped = await fetch(`${store.bucket}/${key}`, { method: "DELETE", headers: headersOf(store) })
  if (!dropped.ok && dropped.status !== 404) throw refusedBy(dropped.status, "deleting the built app")
}

/** @throws {BundleRefused} */
export async function dropBundles(store: BundleStore, app: AppAt): Promise<void> {
  await dropUnder(store, folderOf(app), new Set())
}

/** @throws {BundleRefused} */
export async function dropVersionsBut(store: BundleStore, app: AppAt, kept: ReadonlyArray<number>): Promise<void> {
  await dropUnder(store, `${folderOf(app)}versions/`, new Set(kept.map((version) => versionBundle(app, version))))
}
