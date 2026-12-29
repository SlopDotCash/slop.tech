// spec/chat/index.md, "Story: Attach files to a prompt or message"
export type AttachmentKind = "Image" | "Html" | "Pdf" | "Markdown" | "Text"

export type AttachmentEncoding = "utf8" | "base64"

export const ALLOWED_ATTACHMENT_ACCEPT =
  "image/*,.png,.jpg,.jpeg,.webp,.gif,.svg,.html,.htm,text/html,.pdf,application/pdf,.md,.markdown,text/markdown,.txt,text/plain"

export const ALLOWED_ATTACHMENT_SUMMARY = "Images, HTML, PDF, Markdown, or text files"

const formats: Readonly<Record<string, readonly [AttachmentKind, string]>> = {
  ".png": ["Image", "image/png"],
  ".jpg": ["Image", "image/jpeg"],
  ".jpeg": ["Image", "image/jpeg"],
  ".webp": ["Image", "image/webp"],
  ".gif": ["Image", "image/gif"],
  ".svg": ["Image", "image/svg+xml"],
  ".html": ["Html", "text/html"],
  ".htm": ["Html", "text/html"],
  ".pdf": ["Pdf", "application/pdf"],
  ".md": ["Markdown", "text/markdown"],
  ".markdown": ["Markdown", "text/markdown"],
  ".txt": ["Text", "text/plain"],
}

const DEFAULT_MIME_BY_KIND: Readonly<Record<AttachmentKind, string>> = {
  Image: "image/png",
  Html: "text/html",
  Pdf: "application/pdf",
  Markdown: "text/markdown",
  Text: "text/plain",
}

function fileFormat(name: string) {
  const trimmed = name.trim().toLowerCase()
  const dot = trimmed.lastIndexOf(".")
  return dot > 0 ? formats[trimmed.slice(dot)] : undefined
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
  const extKind = fileFormat(name)?.[0]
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
  return fileFormat(name)?.[1] ?? DEFAULT_MIME_BY_KIND[kind]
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
export function stripDataUrlPrefix(content: string): string {
  const trimmed = content.trim()
  const marker = ";base64,"
  const idx = trimmed.indexOf(marker)
  if (trimmed.startsWith("data:") && idx >= 0) {
    return trimmed.slice(idx + marker.length)
  }
  return trimmed
}
