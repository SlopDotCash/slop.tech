// spec/chat/index.md, "Story: Attach files to a prompt or message"
import {
  isAttachmentAccepted,
  maxAttachmentBytes,
  maxAttachmentsPerTurn,
  maxTurnAttachmentBytes,
  type AttachmentKind,
} from "../gen/chat.ts"

export type { AttachmentKind }

export const MAX_ATTACHMENTS_PER_MESSAGE: number = maxAttachmentsPerTurn
export const MAX_ATTACHMENT_BYTES: number = maxAttachmentBytes
export const MAX_TOTAL_ATTACHMENT_BYTES: number = maxTurnAttachmentBytes

export const ALLOWED_ATTACHMENT_EXTENSIONS: Readonly<Record<AttachmentKind, ReadonlyArray<string>>> = {
  Image: [".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"],
  Html: [".html", ".htm"],
  Pdf: [".pdf"],
  Markdown: [".md", ".markdown"],
  Text: [".txt"],
}

export const ALLOWED_ATTACHMENT_MIME_TYPES: Readonly<Record<AttachmentKind, ReadonlyArray<string>>> = {
  Image: ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"],
  Html: ["text/html"],
  Pdf: ["application/pdf"],
  Markdown: ["text/markdown", "text/x-markdown"],
  Text: ["text/plain"],
}

export const ALLOWED_ATTACHMENT_ACCEPT =
  "image/*,.png,.jpg,.jpeg,.webp,.gif,.svg,.html,.htm,text/html,.pdf,application/pdf,.md,.markdown,text/markdown,.txt,text/plain"

export const ALLOWED_ATTACHMENT_SUMMARY = "Images, HTML, PDF, Markdown, or text files"

export type AttachmentEncoding = "utf8" | "base64"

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

const EXTENSION_TO_KIND: Readonly<Record<string, AttachmentKind>> = {
  ".png": "Image",
  ".jpg": "Image",
  ".jpeg": "Image",
  ".webp": "Image",
  ".gif": "Image",
  ".svg": "Image",
  ".html": "Html",
  ".htm": "Html",
  ".pdf": "Pdf",
  ".md": "Markdown",
  ".markdown": "Markdown",
  ".txt": "Text",
}

const EXTENSION_TO_MIME: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".html": "text/html",
  ".htm": "text/html",
  ".pdf": "application/pdf",
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".txt": "text/plain",
}

const DEFAULT_MIME_BY_KIND: Readonly<Record<AttachmentKind, string>> = {
  Image: "image/png",
  Html: "text/html",
  Pdf: "application/pdf",
  Markdown: "text/markdown",
  Text: "text/plain",
}

function extensionOf(name: string): string {
  const trimmed = name.trim().toLowerCase()
  const dot = trimmed.lastIndexOf(".")
  if (dot <= 0 || dot === trimmed.length - 1) return ""
  return trimmed.slice(dot)
}

function normalizeMime(mimeType: string | undefined): string {
  if (mimeType === undefined) return ""
  return (mimeType.split(";")[0] ?? "").trim().toLowerCase()
}

function classifyMime(mime: string): AttachmentKind | "unsupported" | undefined {
  if (mime === "" || mime === "application/octet-stream") return undefined
  if (mime.startsWith("image/")) return "Image"
  if (mime === "text/html") return "Html"
  if (mime === "application/pdf") return "Pdf"
  if (mime === "text/markdown" || mime === "text/x-markdown") return "Markdown"
  if (mime === "text/plain") return "Text"
  return "unsupported"
}

/** @throws {never} */
export function classifyAttachment(name: string, mimeType?: string): AttachmentKind | undefined {
  const ext = extensionOf(name)
  const extKind = ext === "" ? undefined : EXTENSION_TO_KIND[ext]
  const mime = normalizeMime(mimeType)
  const mimeKind = classifyMime(mime)
  if (mimeKind === "unsupported") return undefined
  if (mimeKind === undefined) return extKind
  if (extKind === undefined) return mimeKind
  if (extKind === mimeKind) return extKind
  if (mimeKind === "Text" && (extKind === "Markdown" || extKind === "Html")) return extKind
  return undefined
}

/** @throws {never} */
export function canonicalMimeType(name: string, kind: AttachmentKind, mimeType?: string): string {
  const mime = normalizeMime(mimeType)
  if (mime !== "" && mime !== "application/octet-stream") {
    if (kind === "Markdown" && mime === "text/plain") return "text/markdown"
    if (kind === "Html" && mime === "text/plain") return "text/html"
    return mime
  }
  const ext = extensionOf(name)
  return EXTENSION_TO_MIME[ext] ?? DEFAULT_MIME_BY_KIND[kind]
}

/** @throws {never} */
export function defaultEncodingFor(kind: AttachmentKind, mimeType: string): AttachmentEncoding {
  if (kind === "Image" && mimeType !== "image/svg+xml") return "base64"
  if (kind === "Pdf") return "base64"
  return "utf8"
}

/** @throws {never} */
export function formatAttachmentBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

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

/** @throws {never} */
export function stripDataUrlPrefix(content: string): string {
  const trimmed = content.trim()
  const marker = ";base64,"
  const idx = trimmed.indexOf(marker)
  if (trimmed.startsWith("data:") && idx >= 0) {
    return trimmed.slice(idx + marker.length)
  }
  return trimmed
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
