// spec/containers/index.md, "Story: Clean up after me"
import { Schema } from "effect"
import { ids } from "./ids.ts"

const sandboxId = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]+$/))
const scope = {
  id: sandboxId,
  org: Schema.String.check(Schema.makeFilter((id) => ids.parse("OrgId", id) !== undefined)),
  project: Schema.String.check(Schema.makeFilter((id) => ids.parse("ProjectId", id) !== undefined)),
}
export const Orphan = Schema.Struct({
  ...scope, provider: Schema.Literal("boat"), kind: Schema.Literal("sandbox"),
  owned: Schema.Literal(false), running: Schema.Literal(false), listed: Schema.Literal(true),
  hours: Schema.Int.check(Schema.isGreaterThanOrEqualTo(24)), costCents: Schema.Natural,
})
export type Orphan = typeof Orphan.Type
export const OrphanInventory = Schema.Struct({
  complete: Schema.Literal(true),
  orphans: Schema.Array(Orphan).check(Schema.makeFilter((rows) => new Set(rows.map((row) => row.id)).size === rows.length)),
})
const target = { ...scope, container: sandboxId }
export const OrphanDelete = Schema.Struct({ ...target, reason: Schema.optional(Schema.String) })
  .check(Schema.makeFilter(({ id, container }) => id === container))
export const OrphanDeletion = Schema.Struct({ ...target, deleted: Schema.Literal(true) })
