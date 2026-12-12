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

export const MineRow = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("mine"),
    op: Schema.Literal("project"),
    orgId: Schema.String,
    projectId: Schema.String,
    name: Schema.String,
    state: Schema.String,
    changedAt: Schema.Number,
    seq: Schema.Number,
  }),
  Schema.Struct({
    kind: Schema.Literal("mine"),
    op: Schema.Literal("changed"),
    orgId: Schema.String,
    projectId: Schema.String,
    changedAt: Schema.Number,
  }),
  Schema.Struct({
    kind: Schema.Literal("mine"),
    op: Schema.Literal("app"),
    orgId: Schema.String,
    projectId: Schema.String,
    at: Schema.Number,
  }),
])
export type MineRow = typeof MineRow.Type

/** @throws {never} */
export function cardMoved(orgId: string, projectId: string, at: number): MineRow {
  return { kind: "mine", op: "app", orgId, projectId, at }
}

export const SharedPart = Schema.Literals(["Design", "AppPreview"])
export type SharedPart = typeof SharedPart.Type

export const ReportedPart = Schema.Literals(["Design", "AppPreview", "PublishedApp"])
export type ReportedPart = typeof ReportedPart.Type

export const ShareAudience = Schema.Literals(["OnlyMe", "Invited", "Anyone"])
export const ShareCan = Schema.Literals(["CanView", "CanEdit"])
export type ShareCan = typeof ShareCan.Type

export const SharesRow = Schema.Struct({
  kind: Schema.Literal("shares"),
  op: Schema.Literal("project"),
  orgId: Schema.String,
  projectId: Schema.String,
  seq: Schema.Number,
  parts: Schema.Array(Schema.Struct({
    part: SharedPart,
    audience: ShareAudience,
    link: Schema.String,
    takenDown: Schema.String,
    grants: Schema.Array(Schema.Struct({ grantee: Schema.String, can: ShareCan })),
  })),
})
export type SharesRow = typeof SharesRow.Type

export const Reason = Schema.String.check(Schema.isMaxLength(500)).annotate({ description: "The reason, in at most 500 characters" })

export const ReportRow = Schema.Struct({
  kind: Schema.Literal("reports"),
  op: Schema.Literal("add"),
  entry: Schema.String,
  orgId: Schema.String,
  projectId: Schema.String,
  part: ReportedPart,
  why: Schema.String,
  who: Schema.String,
  at: Schema.Number,
})
export type ReportRow = typeof ReportRow.Type

export const BuildRow = Schema.Struct({
  kind: Schema.Literal("builds"),
  op: Schema.Literal("add"),
  entry: Schema.String,
  orgId: Schema.String,
  projectId: Schema.String,
  trace: Schema.String,
  outcome: Schema.String,
  why: Schema.String,
  who: Schema.String,
  at: Schema.Number,
  log: Schema.Array(Schema.Struct({ task: Schema.Number, title: Schema.String, state: Schema.String })),
  failing: Schema.String,
})
export type BuildRow = typeof BuildRow.Type

/** @throws {never} */
export function endedLog(build: { readonly steps: Readonly<Record<number, { readonly title: string; readonly state: string }>>; readonly rules: ReadonlyArray<{ readonly text: string; readonly state: string }> }): Pick<BuildRow, "log" | "failing"> {
  return {
    log: Object.entries(build.steps).map(([task, step]) => ({ task: Number(task), title: step.title, state: step.state })).toSorted((a, b) => a.task - b.task),
    failing: build.rules.findLast((rule) => rule.state === "Failing")?.text ?? "",
  }
}

export const sendTrace = (project: string, turn: number) => `${project}/turn-${turn}`
