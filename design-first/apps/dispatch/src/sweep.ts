// spec/hosting/index.md, "Purging the project takes its preview and published app away for good"; spec/hosting/index.md, "Each address keeps its own saved data and users; publishing, going back, stopping, a pause, a takedown, deleting, restoring and renaming keep them; only the purge erases them"
import { Schema } from "effect"
import * as Option from "effect/Option"
import { eraseApp, type AppStores } from "./api.ts"
import type { KeepRoom } from "./platform.ts"
import { routeKeys } from "./routes.ts"

const Erasing = Schema.Struct({ app: Schema.NonEmptyString, at: Schema.Finite })

export interface KvSweepable {
  readonly get: (key: string, type: "text") => Promise<string | null>
  readonly list: (options: { readonly prefix: string; readonly cursor?: string }) => Promise<{ readonly keys: ReadonlyArray<{ readonly name: string }>; readonly list_complete: boolean; readonly cursor?: string }>
  readonly delete: (key: string) => Promise<void>
}

export const eraseAfterMs = 120_000

async function erasing(kv: KvSweepable, key: string): Promise<typeof Erasing.Type | undefined> {
  const raw = await kv.get(key, "text")
  try {
    return Option.getOrUndefined(Schema.decodeUnknownOption(Erasing)(JSON.parse(raw ?? "null")))
  } catch {
    return undefined
  }
}

async function swept(kv: KvSweepable, stores: AppStores, key: string, now: number, keepRoom: KeepRoom): Promise<string | undefined> {
  const tombstone = await erasing(kv, key)
  if (tombstone === undefined || key !== routeKeys.erase(tombstone.app) || tombstone.at < 0 || now < tombstone.at + eraseAfterMs) return undefined
  await eraseApp(stores, tombstone.app, keepRoom, now)
  await kv.delete(key)
  return tombstone.app
}

export async function sweepErased(kv: KvSweepable, stores: AppStores, now: number, keepRoom: KeepRoom): Promise<ReadonlyArray<string>> {
  const erased: Array<string> = []
  let cursor: string | undefined = undefined
  for (;;) {
    const page = await kv.list({ prefix: routeKeys.erase(""), ...(cursor === undefined ? {} : { cursor }) })
    for (const { name } of page.keys) {
      const app = await swept(kv, stores, name, now, keepRoom).catch(() => undefined)
      if (app !== undefined) erased.push(app)
    }
    if (page.list_complete || page.cursor === undefined) return erased
    cursor = page.cursor
  }
}
