import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync, type SQLInputValue } from "node:sqlite"
import type { Instant, SqlDriver, SqlValue } from "@vc/kit"

export interface Database extends SqlDriver {
  /** @throws {never} */ readonly alarm: () => Instant | undefined
  /** @throws {never} */ readonly close: () => void
}

/** @throws {never} */
export function scratchDir(): string {
  return mkdtempSync(join(tmpdir(), "vc-cells-"))
}

/** @throws {never} */
export function openDatabase(path: string): Database {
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

export interface MemorySql {
  readonly query: (op: SqlStatement) => Promise<ReadonlyArray<Record<string, unknown>>>
  readonly batch: (ops: ReadonlyArray<SqlStatement>) => Promise<ReadonlyArray<ReadonlyArray<Record<string, unknown>>>>
  readonly raw: DatabaseSync
  /** @throws {never} */ readonly close: () => void
}

export interface SqlStatement {
  readonly sql: string
  readonly binds: ReadonlyArray<unknown>
}

/** @throws {never} */
function sqlInput(value: unknown): SQLInputValue {
  if (value === null || value === undefined) return null
  if (typeof value === "string" || typeof value === "number" || value instanceof Uint8Array) return value
  if (typeof value === "boolean") return value ? 1 : 0
  return JSON.stringify(value)
}

function ran(db: DatabaseSync, op: SqlStatement): ReadonlyArray<Record<string, unknown>> {
  const statement = db.prepare(op.sql)
  const binds = op.binds.map(sqlInput)
  const lowered = op.sql.trim().toLowerCase()
  if (lowered.startsWith("select") || lowered.startsWith("pragma") || lowered.includes(" returning ")) return statement.all(...binds)
  statement.run(...binds)
  return []
}

/** @throws {never} */
export function memorySql(): MemorySql {
  const raw = new DatabaseSync(":memory:")
  return {
    query: (op) => Promise.resolve(ran(raw, op)),
    batch: (ops) => {
      raw.exec("BEGIN")
      try {
        const out = ops.map((op) => ran(raw, op))
        raw.exec("COMMIT")
        return Promise.resolve(out)
      } catch (err) {
        raw.exec("ROLLBACK")
        return Promise.reject(err instanceof Error ? err : new Error(String(err)))
      }
    },
    raw,
    close: () => {
      try {
        raw.close()
      } catch {
        return
      }
    },
  }
}
