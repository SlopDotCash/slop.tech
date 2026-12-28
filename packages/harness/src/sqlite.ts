import { mkdtempDisposableSync, mkdtempSync, type DisposableTempDir } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import type { Instant, SqlDriver, SqlValue } from "@vc/kit"

export interface Database extends SqlDriver {
  /** @throws {never} */ readonly alarm: () => Instant | undefined
  /** @throws {never} */ readonly close: () => void
}

const scratchRoot = Symbol.for("@vc/harness/scratchRoot")
const worker: NodeJS.Process & { [scratchRoot]?: DisposableTempDir } = process
const vitestFork = worker.env.VITEST_POOL_ID !== undefined && typeof worker.send === "function"

if (vitestFork) {
  const { afterAll } = await import("vitest")
  afterAll(() => {
    worker[scratchRoot]?.remove()
    delete worker[scratchRoot]
  })
}

/** @throws {never} */
export function scratchDir(): string {
  if (!worker[scratchRoot]) {
    const root = mkdtempDisposableSync(join(tmpdir(), "vc-cells-"))
    if (!vitestFork) worker.once("exit", () => root.remove())
    worker[scratchRoot] = root
  }
  return mkdtempSync(join(worker[scratchRoot].path, "d-"))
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
