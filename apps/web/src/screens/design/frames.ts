// spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client"
import { previewAddress, ReviewComment, threadNumberOf, type InstanceKey, type OrgId, type ProjectId } from "@vc/kit"
import { Schema } from "effect"
import { normalizePreviewUrl, type HostingCellFrame, type Watch } from "../../frames.vibe"

const DesignFrameSchema = Schema.Struct({
  version: Schema.Int,
  approvals: Schema.Int,
  changes: Schema.Int,
  share: Schema.Struct({
    on: Schema.Boolean,
    link: Schema.String,
    threadId: Schema.optional(Schema.String),
    sha: Schema.optional(Schema.String),
    version: Schema.optional(Schema.Int),
    expiresAt: Schema.optional(Schema.Int),
    expired: Schema.optional(Schema.Boolean),
    passwordProtected: Schema.optional(Schema.Boolean),
    opens: Schema.Number,
  }),
  comments: Schema.Array(ReviewComment),
})

export type DesignFrame = Schema.Schema.Type<typeof DesignFrameSchema>

export const designOf = (org: OrgId, project: ProjectId): Watch<DesignFrame> => ({
  schema: DesignFrameSchema,
  cell: { kind: "project", org, project },
  area: "review",
  key: "review" as InstanceKey,
})

export function designPreviews(active: HostingCellFrame | undefined) {
  return active && !active.stopped && !active.paused ? active.previews.flatMap((row) => {
    const url = normalizePreviewUrl(row.previewUrl, row.sha, globalThis.location.hostname)
    return row.state === "Live" && row.threadId && row.thread === threadNumberOf(row.threadId) && row.sha && url ? [{ ...row, url, sha: row.sha, threadId: row.threadId }] : []
  }).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)) : []
}

export const VersionSchema = Schema.Struct({
  n: Schema.Number,
  minutesAgo: Schema.Number,
  url: Schema.String,
})

export type CommentRow = typeof ReviewComment.Type
export type VersionRow = Schema.Schema.Type<typeof VersionSchema>

export function isPrototypeVersion(version: VersionRow): boolean {
  return Number.isSafeInteger(version.n) && version.n > 0 && previewAddress(version.url, globalThis.location.hostname)?.kind === "review"
}

export const commentVariant = { open: "warning", sent: "info", resolved: "success" } as const

export const threadOf = (value: unknown): string | undefined =>
  typeof value === "object" && value !== null && "thread" in value && typeof value.thread === "string" ? value.thread : undefined
