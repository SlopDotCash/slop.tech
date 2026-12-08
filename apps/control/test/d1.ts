import { memorySql } from "@vc/harness";
import type { DatabaseSync } from "node:sqlite";
import { d1FromBridge, type D1DatabaseLike } from "../src/db.vibe";

/** @throws {never} */
export function memoryD1(): { readonly db: D1DatabaseLike; readonly raw: DatabaseSync; /** @throws {never} */ readonly close: () => void } {
  const sql = memorySql();
  return { db: d1FromBridge(sql), raw: sql.raw, close: sql.close };
}
