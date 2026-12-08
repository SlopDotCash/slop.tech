import { Schema } from "effect"

export const recordAreas = ["People", "Team", "Staff", "Sharing", "Publishing", "Plan"] as const

export const RecordRow = Schema.Struct({
  kind: Schema.Literal("record"),
  op: Schema.Literal("add"),
  orgId: Schema.String,
  entry: Schema.String,
  area: Schema.Literals(recordAreas),
  who: Schema.String,
  what: Schema.String,
  about: Schema.String,
  at: Schema.Number,
})
export type RecordRow = typeof RecordRow.Type

/** @throws {never} */
export function recordRow(entry: Omit<RecordRow, "kind" | "op">): RecordRow {
  return { kind: "record", op: "add", ...entry }
}

export const SpaceRow = Schema.Struct({
  kind: Schema.Literal("spaces"),
  op: Schema.Literal("upsert"),
  personId: Schema.String,
  orgId: Schema.String,
  space: Schema.String,
  name: Schema.String,
  watched: Schema.String,
  phase: Schema.String,
  suspended: Schema.Boolean,
  accountDeleted: Schema.Boolean,
  seq: Schema.Number,
})
export type SpaceRow = typeof SpaceRow.Type

export const MineRow = Schema.Struct({
  kind: Schema.Literal("mine"),
  op: Schema.Literal("project"),
  orgId: Schema.String,
  projectId: Schema.String,
  name: Schema.String,
  state: Schema.String,
  changedAt: Schema.Number,
  seq: Schema.Number,
})
export type MineRow = typeof MineRow.Type

export const SharedPart = Schema.Literals(["Design", "AppPreview"])
export type SharedPart = typeof SharedPart.Type

export const SharesRow = Schema.Struct({
  kind: Schema.Literal("shares"),
  op: Schema.Literal("project"),
  orgId: Schema.String,
  projectId: Schema.String,
  seq: Schema.Number,
  parts: Schema.Array(Schema.Struct({
    part: SharedPart,
    audience: Schema.String,
    link: Schema.String,
    takenDown: Schema.String,
    grants: Schema.Array(Schema.Struct({ grantee: Schema.String, can: Schema.String })),
  })),
})
export type SharesRow = typeof SharesRow.Type
