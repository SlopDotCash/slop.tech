// spec/hosting/index.md, "Sign-in mail comes from slop.tech, names the address, carries nothing the app wrote, and keeps within limits per email, place, network, app and account, counting the app's users apart from newcomers"; spec/hosting/index.md, "Each address keeps its own saved data and users; publishing, going back, stopping, a pause, a takedown, deleting, restoring and renaming keep them; only the purge erases them"
import { answerStore, type AppStores, type StoreEnv } from "./api.ts"
import { pruneExpired, ready, type Sql, type SqlValue } from "./store.ts"

export interface DurableSqlLike {
  readonly exec: (query: string, ...binds: Array<SqlValue>) => { readonly toArray: () => Array<Record<string, SqlValue>> }
  readonly databaseSize: number
}

export interface DurableStateLike {
  readonly storage: {
    readonly sql: DurableSqlLike
    readonly transactionSync: <A>(body: () => A) => A
    readonly getAlarm: () => Promise<number | null>
    readonly setAlarm: (atMs: number) => Promise<void>
  }
}

export interface DurableNamespaceLike {
  readonly idFromName: (name: string) => unknown
  readonly get: (id: never) => { readonly fetch: (request: Request) => Promise<Response> }
}

/** @throws {never} */
export function durableSql(sql: DurableSqlLike): Sql {
  return { exec: (query, ...binds) => sql.exec(query, ...binds).toArray(), size: () => sql.databaseSize }
}

/** @throws {never} */
export function durableAppStores(namespace: DurableNamespaceLike): AppStores {
  return { at: (address) => namespace.get(namespace.idFromName(address) as never) }
}

export class AppStore {
  readonly #sql: Sql
  readonly #env: StoreEnv
  readonly #state: DurableStateLike

  constructor(state: DurableStateLike, env: StoreEnv) {
    this.#sql = { ...durableSql(state.storage.sql), transaction: (body) => state.storage.transactionSync(body) }
    this.#env = env
    this.#state = state
  }

  fetch(request: Request): Promise<Response> {
    return answerStore(this.#sql, this.#env, request, async (next) => {
      const current = await this.#state.storage.getAlarm()
      if (current === null || next < current) await this.#state.storage.setAlarm(next)
    })
  }

  async alarm(): Promise<void> {
    if (!ready(this.#sql)) return
    const next = pruneExpired(this.#sql, Date.now())
    if (next !== undefined) await this.#state.storage.setAlarm(next)
  }
}
