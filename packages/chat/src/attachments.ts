// spec/chat/index.md, "Story: Attach files to a prompt or message"
import {
  ALLOWED_ATTACHMENT_SUMMARY,
  canonicalMimeType,
  classifyAttachment,
  defaultEncodingFor,
  formatAttachmentBytes,
  type AttachmentEncoding,
} from "@vc/kit"
import {
  isAttachmentAccepted,
  maxAttachmentBytes,
  maxAttachmentsPerTurn,
  maxTurnAttachmentBytes,
  type AttachmentKind,
} from "../gen/chat.ts"

export {
  ALLOWED_ATTACHMENT_ACCEPT,
  ALLOWED_ATTACHMENT_SUMMARY,
  canonicalMimeType,
  classifyAttachment,
  defaultEncodingFor,
  formatAttachmentBytes,
  stripDataUrlPrefix,
  type AttachmentEncoding,
} from "@vc/kit"
export type { AttachmentKind }

export const MAX_ATTACHMENTS_PER_MESSAGE: number = maxAttachmentsPerTurn
export const MAX_ATTACHMENT_BYTES: number = maxAttachmentBytes
export const MAX_TOTAL_ATTACHMENT_BYTES: number = maxTurnAttachmentBytes

export interface PromptAttachment {
  readonly sha256?: string
  readonly id: string
  readonly name: string
  readonly mimeType: string
  readonly kind: AttachmentKind
  readonly bytes: number
  readonly content?: string
  readonly encoding?: AttachmentEncoding
}

export interface PromptAttachmentInput {
  readonly sha256?: string
  readonly stored?: boolean
  readonly id?: string
  readonly name: string
  readonly mimeType?: string
  readonly bytes: number
  readonly content?: string
  readonly encoding?: AttachmentEncoding
}

export type AttachmentRejectionReason =
  | "unsupported_type"
  | "invalid_size"
  | "file_too_large"
  | "too_many_files"
  | "total_size_exceeded"

export type AttachmentValidationResult =
  | { readonly ok: true; readonly attachments: ReadonlyArray<PromptAttachment>; readonly totalBytes: number }
  | { readonly ok: false; readonly reason: AttachmentRejectionReason; readonly fileName: string; readonly message: string }

/** @throws {never} */
export function normalizeAttachment(input: PromptAttachmentInput, fallbackIndex: number = 0): PromptAttachment | undefined {
  const name = input.name.trim()
  if (name === "") return undefined
  if (!Number.isSafeInteger(input.bytes)) return undefined
  const kind = classifyAttachment(name, input.mimeType)
  if (kind === undefined || !isAttachmentAccepted(true, input.bytes)) return undefined
  const mimeType = canonicalMimeType(name, kind, input.mimeType)
  const encoding = input.encoding ?? defaultEncodingFor(kind, mimeType)
  const id = input.id !== undefined && input.id.trim() !== ""
    ? input.id.trim()
    : `att_${fallbackIndex + 1}_${name.replace(/[^A-Za-z0-9._-]/g, "_")}`
  return {
    id,
    name,
    mimeType,
    kind,
    bytes: input.bytes,
    ...(input.sha256 === undefined ? {} : { sha256: input.sha256 }),
    ...(input.content === undefined ? {} : { content: input.content }),
    encoding,
  }
}

/** @throws {never} */
export function validateAttachmentBatch(
  incoming: ReadonlyArray<PromptAttachmentInput>,
  existing: ReadonlyArray<PromptAttachment> = [],
): AttachmentValidationResult {
  let count = existing.length
  let totalBytes = existing.reduce((sum, item) => sum + item.bytes, 0)
  const accepted: Array<PromptAttachment> = []
  for (let i = 0; i < incoming.length; i += 1) {
    const raw = incoming[i]
    if (raw === undefined) continue
    const fileName = raw.name.trim() || "unnamed file"
    const kind = classifyAttachment(fileName, raw.mimeType)
    if (kind === undefined) {
      return {
        ok: false,
        reason: "unsupported_type",
        fileName,
        message: `${fileName} is not a supported file type. Allowed: ${ALLOWED_ATTACHMENT_SUMMARY}.`,
      }
    }
    if (!Number.isSafeInteger(raw.bytes) || raw.bytes < 0) {
      return {
        ok: false,
        reason: "invalid_size",
        fileName,
        message: `${fileName} has an invalid file size.`,
      }
    }
    if (raw.bytes > MAX_ATTACHMENT_BYTES) {
      return {
        ok: false,
        reason: "file_too_large",
        fileName,
        message: `${fileName} is larger than the ${formatAttachmentBytes(MAX_ATTACHMENT_BYTES)} per-file limit.`,
      }
    }
    if (count + 1 > MAX_ATTACHMENTS_PER_MESSAGE) {
      return {
        ok: false,
        reason: "too_many_files",
        fileName,
        message: `At most ${MAX_ATTACHMENTS_PER_MESSAGE} files can be attached per message.`,
      }
    }
    if (totalBytes + raw.bytes > MAX_TOTAL_ATTACHMENT_BYTES) {
      return {
        ok: false,
        reason: "total_size_exceeded",
        fileName,
        message: `Attachments exceed the ${formatAttachmentBytes(MAX_TOTAL_ATTACHMENT_BYTES)} total per-message limit.`,
      }
    }
    const normalized = normalizeAttachment(raw, count)
    if (normalized === undefined) {
      return {
        ok: false,
        reason: "unsupported_type",
        fileName,
        message: `${fileName} could not be attached.`,
      }
    }
    accepted.push(normalized)
    count += 1
    totalBytes += normalized.bytes
  }
  return { ok: true, attachments: accepted, totalBytes }
}

const MAX_INLINE_TEXT_CHARS = 32_768

/** @throws {never} */
export function formatAttachmentPromptContext(attachments: ReadonlyArray<PromptAttachment>): string {
  if (attachments.length === 0) return ""
  return attachments
    .map((att) => {
      const header = `[Attachment: ${att.name} (${att.kind}, ${att.mimeType}, ${att.bytes} bytes)]`
      const isTextLike = att.kind === "Html" || att.kind === "Markdown" || att.kind === "Text" || att.mimeType === "image/svg+xml"
      if (isTextLike && att.content !== undefined && att.content.length > 0 && att.encoding !== "base64") {
        const body = att.content.length > MAX_INLINE_TEXT_CHARS
          ? `${att.content.slice(0, MAX_INLINE_TEXT_CHARS)}\n…(truncated)`
          : att.content
        return `${header}\n${body}`
      }
      return header
    })
    .join("\n\n")
}
