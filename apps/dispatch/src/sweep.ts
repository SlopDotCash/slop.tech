// spec/hosting/index.md, "Purging the project takes its preview and published app away for good"; spec/hosting/index.md, "Each address keeps its own saved data and users; publishing, going back, stopping, a pause, a takedown, deleting, restoring and renaming keep them; only the purge erases them"
import { Schema } from "effect"
import * as Option from "effect/Option"
import { eraseApp, type AppStores } from "./api.ts"
import { routeKeys } from "./routes.ts"

const Erasing = Schema.Struct({ app: Schema.String, at: Schema.Number })

export interface KvSweepable {
  readonly get: (key: string, type: "text") => Promise<string | null>
  readonly list: (options: { readonly prefix: string; readonly cursor?: string }) => Promise<{ readonly keys: ReadonlyArray<{ readonly name: string }>; readonly list_complete: boolean; readonly cursor?: string }>
  readonly delete: (key: string) => Promise<void>
}

async function erasing(kv: KvSweepable, key: string): Promise<string | undefined> {
  const raw = await kv.get(key, "text")
  try {
    return Option.getOrUndefined(Schema.decodeUnknownOption(Erasing)(JSON.parse(raw ?? "null")))?.app
  } catch {
    return undefined
  }
}

export async function sweepErased(kv: KvSweepable, stores: AppStores): Promise<ReadonlyArray<string>> {
  const erased: Array<string> = []
  let cursor: string | undefined = undefined
  for (;;) {
    const page = await kv.list({ prefix: routeKeys.erase(""), ...(cursor === undefined ? {} : { cursor }) })
    for (const { name } of page.keys) {
      const app = await erasing(kv, name)
      if (app !== undefined) {
        await eraseApp(stores, app)
        erased.push(app)
      }
      await kv.delete(name)
    }
    if (page.list_complete || page.cursor === undefined) return erased
    cursor = page.cursor
  }
}
