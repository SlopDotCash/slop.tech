import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import type { Instant, SqlDriver, SqlValue } from "../src/index.ts"

export interface OpenedSqlite extends SqlDriver {
  /** @throws {never} */ readonly alarm: () => Instant | undefined
  /** @throws {never} */ readonly close: () => void
}

/** @throws {never} */
export function scratchDir(): string {
  return mkdtempSync(join(tmpdir(), "vc-kit-"))
}

/** @throws {never} */
export function parseJson(text: string): unknown {
  return JSON.parse(text)
}

/** @throws {never} */
export function openSqlite(path: string): OpenedSqlite {
  const db = new DatabaseSync(path)
  let alarm: Instant | undefined
  return {
    rows: <R>(sql: string, ...binds: ReadonlyArray<SqlValue>) => db.prepare(sql).all(...binds).map((row) => ({ ...row })) as unknown as ReadonlyArray<R>,
    run: (sql, ...binds) => {
      db.prepare(sql).run(...binds)
    },
    transaction: (body) => {
      db.exec("begin")
      try {
        const value = body()
        db.exec("commit")
        return value
      } catch (error) {
        db.exec("rollback")
        throw error
      }
    },
    setAlarm: (at) => {
      alarm = at
    },
    alarm: () => alarm,
    close: () => db.close(),
  }
}
