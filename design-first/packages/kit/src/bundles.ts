import { Option, Schema } from "effect"
import type { Endpoints, OrgId, ProjectId, StorageBucket } from "./kit.ts"
import { type S3Keys, s3KeySecrets, s3KeysOf, signS3 } from "./s3.ts"

const AppFile = Schema.Struct({ path: Schema.String, base64: Schema.String })
export const AppBundle = Schema.Struct({
  files: Schema.Array(AppFile),
  commit: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/))),
  source: Schema.optionalKey(Schema.Array(AppFile)),
})

export type AppFile = typeof AppFile.Type
export type AppBundle = typeof AppBundle.Type

const KeptSource = Schema.Struct({ source: Schema.Array(AppFile) })

type HttpStore = {
  readonly bucket: string
  readonly keys: S3Keys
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

export const bundleStoreSecrets: ReadonlyArray<string> = [...s3KeySecrets, "R2_CACHE_BUCKET", "TWIN_NAMESPACE"]

/** @throws {never} */
export function bundleStoreOf(secrets: Readonly<Record<string, string>>, endpoints: Endpoints): BundleStoreWiring {
  if (endpoints.storage) return { kind: "wired", store: { storage: endpoints.storage } }
  const keys = s3KeysOf(secrets)
  const bucket = secrets.R2_CACHE_BUCKET ?? ""
  const missing = [...(endpoints.r2 === "" ? ["VC_ENDPOINTS.r2"] : []), ...(keys === undefined ? s3KeySecrets : []), ...(bucket === "" ? ["R2_CACHE_BUCKET"] : [])]
  if (keys === undefined || missing.length > 0) return { kind: "unwired", missing }
  const namespace = secrets.TWIN_NAMESPACE ?? ""
  return {
    kind: "wired",
    store: {
      bucket: `${endpoints.r2.replace(/\/+$/, "")}/${encodeURIComponent(bucket)}`,
      keys,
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

/** @throws {never} */
export function sourceOfBundle(key: string): string {
  return key.replace(/\.json$/, ".source.json")
}

/** @throws {never} */
export async function sendS3(store: HttpStore, method: string, url: string, body?: string | Uint8Array<ArrayBuffer>, extra: Readonly<Record<string, string>> = {}): Promise<Response> {
  const signed = await signS3(store.keys, method, url, body, extra)
  return fetch(signed.url, {
    method,
    headers: { ...signed.headers, ...(store.namespace === undefined ? {} : { "x-vibestack-namespace": store.namespace }) },
    ...(body === undefined ? {} : { body }),
  })
}

function refusedBy(status: number, what: string): BundleRefused {
  return new BundleRefused(`the app store refused ${what} (${status})`, status === 408 || status === 429 || status >= 500)
}

async function putText(store: BundleStore, key: string, body: string): Promise<void> {
  if ("storage" in store) {
    await store.storage.put(key, body)
    return
  }
  const response = await sendS3(store, "PUT", `${store.bucket}/${key}`, body, { "content-type": "application/json" })
  if (!response.ok) throw refusedBy(response.status, "keeping the built app")
}

async function getText(store: BundleStore, key: string): Promise<string | undefined> {
  const response = "storage" in store ? await store.storage.get(key) : await sendS3(store, "GET", `${store.bucket}/${key}`)
  if (response === null || ("status" in response && response.status === 404)) return undefined
  if ("ok" in response && !response.ok) throw refusedBy(response.status, "reading the built app")
  return response.text()
}

/** @throws {BundleRefused} */
export async function putBundle(store: BundleStore, key: string, bundle: AppBundle): Promise<void> {
  const { source, ...site } = bundle
  if (source !== undefined) await putText(store, sourceOfBundle(key), JSON.stringify({ source }))
  await putText(store, key, JSON.stringify(site))
}

/** @throws {BundleRefused} */
export async function getBundle(store: BundleStore, key: string): Promise<AppBundle | undefined> {
  const text = await getText(store, key)
  if (text === undefined) return undefined
  const parsed = Schema.decodeUnknownOption(Schema.fromJsonString(AppBundle))(text)
  if (Option.isNone(parsed)) throw new BundleRefused(`the built app at ${key} is not a bundle`, false)
  const { files, commit } = parsed.value
  return commit === undefined ? { files } : { files, commit }
}

/** @throws {BundleRefused} */
export async function getSource(store: BundleStore, key: string): Promise<ReadonlyArray<AppFile> | undefined> {
  const text = await getText(store, sourceOfBundle(key))
  if (text !== undefined) {
    const parsed = Schema.decodeUnknownOption(Schema.fromJsonString(KeptSource))(text)
    if (Option.isNone(parsed)) throw new BundleRefused(`the app's code at ${key} is not code`, false)
    return parsed.value.source
  }
  const whole = await getText(store, key)
  const inline = whole === undefined ? undefined : Schema.decodeUnknownOption(Schema.fromJsonString(AppBundle))(whole)
  return inline === undefined || Option.isNone(inline) ? undefined : inline.value.source
}

/** @throws {BundleRefused} */
export async function keepSource(store: BundleStore, from: string, to: string): Promise<void> {
  const source = await getSource(store, from)
  if (source !== undefined) await putText(store, sourceOfBundle(to), JSON.stringify({ source }))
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
    const listed = await sendS3(store, "GET", `${store.bucket}?${new URLSearchParams({ prefix }).toString()}`)
    if (listed.status === 404) return
    if (!listed.ok) throw refusedBy(listed.status, "listing the built app")
    const keys = Array.from((await listed.text()).matchAll(/<Key>([^<]*)<\/Key>/g), (found) => found[1] ?? "").filter((key) => key !== "" && !keeps.has(key))
    if (keys.length === 0) return
    for (const key of keys) await dropKey(store, key)
  }
  throw new BundleRefused(`the built app under ${prefix} is still listed after ${String(listRounds)} rounds of deleting it`, true)
}

async function dropKey(store: BundleStore, key: string): Promise<void> {
  if ("storage" in store) return store.storage.delete(key)
  const dropped = await sendS3(store, "DELETE", `${store.bucket}/${key}`)
  if (!dropped.ok && dropped.status !== 404) throw refusedBy(dropped.status, "deleting the built app")
}

/** @throws {BundleRefused} */
export async function dropBundle(store: BundleStore, key: string): Promise<void> {
  await dropKey(store, sourceOfBundle(key))
  await dropKey(store, key)
}

/** @throws {BundleRefused} */
export async function dropBundles(store: BundleStore, app: AppAt): Promise<void> {
  await dropUnder(store, folderOf(app), new Set())
}

/** @throws {BundleRefused} */
export async function dropVersionsBut(store: BundleStore, app: AppAt, kept: ReadonlyArray<number>): Promise<void> {
  await dropUnder(store, `${folderOf(app)}versions/`, new Set(kept.flatMap((version) => [versionBundle(app, version), sourceOfBundle(versionBundle(app, version))])))
}
