// spec/chat/index.md, "Story: Attach files to a prompt or message"; spec/projects/index.md, "Story: Start a project from a prompt"
import { SurplusTier } from "@vc/kit"
import { Schema } from "effect"
import { draftFile } from "./shell/browser.ts"
export type AttachmentKind = "Image" | "Html" | "Pdf" | "Markdown" | "Text"

export type AttachmentEncoding = "utf8" | "base64"

export const MAX_ATTACHMENTS_PER_MESSAGE = 10
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
export const MAX_TOTAL_ATTACHMENT_BYTES = 25 * 1024 * 1024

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

export interface PromptAttachment {
  readonly id: string
  readonly name: string
  readonly mimeType: string
  readonly kind: AttachmentKind
  readonly bytes: number
  readonly content?: string
  readonly sha256?: string
  readonly encoding?: AttachmentEncoding
}

export interface PromptAttachmentInput {
  readonly id?: string
  readonly name: string
  readonly mimeType?: string
  readonly bytes: number
  readonly content?: string
  readonly sha256?: string
  readonly encoding?: AttachmentEncoding
}

export type AttachmentRejectionReason =
  | "unsupported-type"
  | "invalid-size"
  | "file-too-large"
  | "too-many-files"
  | "total-size-exceeded"
  | "read-failed"

export type AttachmentValidationResult =
  | { readonly ok: true; readonly attachments: ReadonlyArray<PromptAttachment>; readonly totalBytes: number }
  | { readonly ok: false; readonly reason: AttachmentRejectionReason; readonly fileName: string; readonly message: string }

export interface HomeDraft {
  readonly tier?: SurplusTier
  readonly prompt: string
  readonly attachments: ReadonlyArray<PromptAttachment>
  readonly person?: string
}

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

const KIND_LABELS: Readonly<Record<AttachmentKind, string>> = {
  Image: "IMG",
  Html: "HTML",
  Pdf: "PDF",
  Markdown: "MD",
  Text: "TXT",
}

const KIND_NAMES: Readonly<Record<AttachmentKind, string>> = {
  Image: "Image",
  Html: "HTML",
  Pdf: "PDF",
  Markdown: "Markdown",
  Text: "Text",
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

export function defaultEncodingFor(kind: AttachmentKind, mimeType: string): AttachmentEncoding {
  if (kind === "Image" && mimeType !== "image/svg+xml") return "base64"
  if (kind === "Pdf") return "base64"
  return "utf8"
}

export function formatAttachmentBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function attachmentKindLabel(kind: AttachmentKind): string {
  return KIND_LABELS[kind]
}

export function attachmentKindName(kind: AttachmentKind): string {
  return KIND_NAMES[kind]
}

export function stripDataUrlPrefix(content: string): string {
  const trimmed = content.trim()
  const marker = ";base64,"
  const idx = trimmed.indexOf(marker)
  if (trimmed.startsWith("data:") && idx >= 0) {
    return trimmed.slice(idx + marker.length)
  }
  return trimmed
}

export function attachmentPreviewSrc(attachment: PromptAttachment): string | undefined {
  if (attachment.kind !== "Image") return undefined
  const raw = attachment.content?.trim()
  if (!raw) return undefined
  if (raw.startsWith("data:")) return raw
  if (attachment.mimeType === "image/svg+xml" && attachment.encoding !== "base64") {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`
  }
  return `data:${attachment.mimeType};base64,${raw}`
}

export function normalizeAttachment(input: PromptAttachmentInput, fallbackIndex: number = 0): PromptAttachment | undefined {
  const name = input.name.trim()
  if (name === "") return undefined
  if (!Number.isSafeInteger(input.bytes) || input.bytes < 0 || input.bytes > MAX_ATTACHMENT_BYTES) return undefined
  const kind = classifyAttachment(name, input.mimeType)
  if (kind === undefined) return undefined
  const mimeType = canonicalMimeType(name, kind, input.mimeType)
  const encoding = input.encoding ?? defaultEncodingFor(kind, mimeType)
  const cleanName = name.replace(/[^A-Za-z0-9.-]/g, "-")
  const id = input.id !== undefined && input.id.trim() !== ""
    ? input.id.trim()
    : `att-${fallbackIndex + 1}-${cleanName}`
  return {
    id,
    name,
    mimeType,
    kind,
    bytes: input.bytes,
    ...(input.content === undefined ? {} : { content: input.content }),
    encoding,
  }
}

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
        reason: "unsupported-type",
        fileName,
        message: `${fileName} is not a supported file type. Allowed: ${ALLOWED_ATTACHMENT_SUMMARY}.`,
      }
    }
    if (!Number.isSafeInteger(raw.bytes) || raw.bytes < 0) {
      return {
        ok: false,
        reason: "invalid-size",
        fileName,
        message: `${fileName} has an invalid file size.`,
      }
    }
    if (raw.bytes > MAX_ATTACHMENT_BYTES) {
      return {
        ok: false,
        reason: "file-too-large",
        fileName,
        message: `${fileName} is larger than the ${formatAttachmentBytes(MAX_ATTACHMENT_BYTES)} per-file limit.`,
      }
    }
    if (count + 1 > MAX_ATTACHMENTS_PER_MESSAGE) {
      return {
        ok: false,
        reason: "too-many-files",
        fileName,
        message: `At most ${MAX_ATTACHMENTS_PER_MESSAGE} files can be attached per message.`,
      }
    }
    if (totalBytes + raw.bytes > MAX_TOTAL_ATTACHMENT_BYTES) {
      return {
        ok: false,
        reason: "total-size-exceeded",
        fileName,
        message: `Attachments exceed the ${formatAttachmentBytes(MAX_TOTAL_ATTACHMENT_BYTES)} total per-message limit.`,
      }
    }
    const normalized = normalizeAttachment(raw, count)
    if (normalized === undefined) {
      return {
        ok: false,
        reason: "unsupported-type",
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

export function toAttachmentInput(attachment: PromptAttachment): PromptAttachmentInput {
  return {
    id: attachment.id,
    name: attachment.name,
    mimeType: attachment.mimeType,
    bytes: attachment.bytes,
    ...(attachment.content === undefined ? {} : { content: attachment.content }),
    ...(attachment.content === undefined && attachment.sha256 ? { sha256: attachment.sha256 } : {}),
    ...(attachment.encoding === undefined ? {} : { encoding: attachment.encoding }),
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000
  const parts: Array<string> = []
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)))
  }
  return btoa(parts.join(""))
}

async function readFileText(file: File): Promise<string> {
  const data = await file.arrayBuffer()
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data)
}

async function readFileBase64(file: File): Promise<string> {
  if (typeof FileReader !== "undefined") {
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => (typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read file")))
        reader.onerror = () => reject(new Error("Could not read file"))
        reader.readAsDataURL(file)
      })
      return stripDataUrlPrefix(dataUrl)
    } catch {
      if (typeof file.arrayBuffer !== "function") throw new Error("Could not read file")
    }
  }
  if (typeof file.arrayBuffer === "function") {
    const buffer = await file.arrayBuffer()
    return bytesToBase64(new Uint8Array(buffer))
  }
  throw new Error("Could not read file")
}

export async function readBrowserFiles(
  files: ReadonlyArray<File>,
  existing: ReadonlyArray<PromptAttachment> = [],
): Promise<AttachmentValidationResult> {
  if (files.length === 0) {
    return { ok: true, attachments: [], totalBytes: existing.reduce((sum, item) => sum + item.bytes, 0) }
  }
  const descriptors: ReadonlyArray<PromptAttachmentInput> = files.map((file) => {
    return {
      id: `att-${crypto.randomUUID()}`,
      name: file.name,
      mimeType: file.type || undefined,
      bytes: file.size,
    }
  })
  const precheck = validateAttachmentBatch(descriptors, existing)
  if (!precheck.ok) return precheck

  const loaded: Array<PromptAttachment> = []
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i]
    const meta = precheck.attachments[i]
    if (file === undefined || meta === undefined) continue
    try {
      const encoding = meta.encoding ?? defaultEncodingFor(meta.kind, meta.mimeType)
      const content = encoding === "base64" ? await readFileBase64(file) : await readFileText(file)
      loaded.push({ ...meta, content, encoding })
    } catch {
      return {
        ok: false,
        reason: "read-failed",
        fileName: meta.name,
        message: `Could not read ${meta.name}. Try attaching it again.`,
      }
    }
  }
  return { ok: true, attachments: loaded, totalBytes: precheck.totalBytes }
}

const isAttachmentKind = (value: unknown): value is AttachmentKind =>
  value === "Image" || value === "Html" || value === "Pdf" || value === "Markdown" || value === "Text"

export function isPromptAttachment(value: unknown): value is PromptAttachment {
  if (typeof value !== "object" || value === null) return false
  const record = value as Record<string, unknown>
  if (typeof record.id !== "string" || record.id.trim() === "") return false
  if (typeof record.name !== "string" || record.name.trim() === "") return false
  if (typeof record.mimeType !== "string") return false
  if (!isAttachmentKind(record.kind)) return false
  if (typeof record.bytes !== "number" || !Number.isSafeInteger(record.bytes) || record.bytes < 0) return false
  if (record.content !== undefined && typeof record.content !== "string") return false
  if (record.sha256 !== undefined) return false
  if (record.encoding !== undefined && record.encoding !== "utf8" && record.encoding !== "base64") return false
  return true
}

const HOME_DRAFT_KEY = "slop.home-draft.v1"
type StoredDraft = HomeDraft & { readonly revision?: string }
type Drafts = readonly [StoredDraft, ...StoredDraft[]]
const blank = (person?: string): StoredDraft => ({ person, prompt: "", attachments: [] })
const hidden = blank()
const draftListeners = new Set<() => void>()
export function subscribeHomeDraft(listener: () => void) {
  draftListeners.add(listener)
  return () => { draftListeners.delete(listener) }
}

const hasContent = (draft: HomeDraft) => draft.prompt.trim() !== "" || draft.attachments.length > 0
const sameBrief = (a: HomeDraft, b: HomeDraft) => a.prompt.trim() === b.prompt.trim() &&
  a.attachments.length === b.attachments.length && a.attachments.every((file, index) => file.id === b.attachments[index]?.id)
let memoryDrafts: { readonly items: Drafts; readonly saved: boolean } | undefined
let person: string | undefined
type FileRead = { readonly kind: "idle" | "reading" } | { readonly kind: "failed"; readonly message: string }
const idle: FileRead = { kind: "idle" }
let fileRead: FileRead = idle
export const homeFileRead = () => fileRead
function notifyDraft() {
  for (const listener of draftListeners) listener()
}

export const draftOwner = () => person

function readDraft(raw: unknown): StoredDraft | undefined {
  if (!raw || typeof raw !== "object" || !("prompt" in raw) || typeof raw.prompt !== "string") return
  const owner = "person" in raw ? raw.person : undefined
  if (owner !== undefined && (typeof owner !== "string" || !owner)) return
  if (!("attachments" in raw) || !Array.isArray(raw.attachments)) return
  const revision = "revision" in raw ? raw.revision : undefined
  if (revision !== undefined && (typeof revision !== "string" || !revision)) return
  const tier = "tier" in raw && Schema.is(SurplusTier)(raw.tier) ? raw.tier : undefined
  return { prompt: raw.prompt, tier, attachments: raw.attachments.filter(isPromptAttachment), person: owner, revision }
}

function storedDrafts(): Drafts {
  if (typeof window === "undefined") return [blank(person)]
  try {
    const saved = window.sessionStorage.getItem(HOME_DRAFT_KEY)
    const raw: unknown = saved && JSON.parse(saved)
    const active = readDraft(raw)
    if (!active) return [blank(person)]
    const older: ReadonlyArray<unknown> = raw && typeof raw === "object" && "previous" in raw && Array.isArray(raw.previous) ? raw.previous : []
    return [active, ...older.flatMap((item) => {
      const draft = readDraft(item)
      return draft?.person && hasContent(draft) ? [draft] : []
    })]
  } catch {
    return [blank(person)]
  }
}

const drafts = () => (memoryDrafts ??= { items: storedDrafts(), saved: true }).items
export const homeDraftUnsaved = () => memoryDrafts?.saved === false

export function loadHomeDraft(): StoredDraft {
  const [current] = drafts()
  return current.person && current.person !== person ? hidden : current
}

export function restoreHomeDraft(): HomeDraft {
  memoryDrafts = undefined
  return loadHomeDraft()
}

export function releaseDraftFiles(files: ReadonlyArray<PromptAttachment>) {
  if (typeof window === "undefined" || !files.length) return
  const retained = new Set(drafts().flatMap((draft) => draft.attachments.map((file) => file.id)))
  for (const { id } of files) if (!retained.has(id)) void draftFile(id, "remove").catch(() => undefined)
}

function writeDrafts([current, ...previous]: Drafts): boolean {
  if (typeof window === "undefined") return true
  try {
    if (!previous.length && !hasContent(current)) window.sessionStorage.removeItem(HOME_DRAFT_KEY)
    else window.sessionStorage.setItem(HOME_DRAFT_KEY, JSON.stringify(
      { ...current, previous: previous.length ? previous : undefined },
      (key, value: unknown) => key === "content" ? undefined : value,
    ))
    return true
  } catch {
    return false
  }
}

function persist(next: Drafts, forgetOwner = false): boolean {
  const before = drafts()
  const saved = writeDrafts(next)
  memoryDrafts = { items: next, saved }
  if (!saved && forgetOwner) writeDrafts([blank()])
  if (before.length !== next.length || before[0].attachments !== next[0].attachments) {
    releaseDraftFiles(before.flatMap((draft) => draft.attachments))
  }
  notifyDraft()
  return saved
}

export function scopeHomeDraft(next: string | undefined) {
  const [active, ...previous] = drafts()
  person = next
  const changed = active.person !== undefined && active.person !== next
  const retained = previous.filter((draft) => next && draft.person === next)
  if (active.person === next && retained.length === previous.length) return
  if (changed) fileRead = idle
  persist([changed ? blank(next) : { ...active, person: next }, ...retained], true)
}

export function saveHomeDraft(draft: HomeDraft): boolean {
  const [active, ...previous] = drafts()
  if (draft.person && draft.person !== person) return false
  if (fileRead.kind === "failed" || (hasContent(active) && !hasContent(draft))) fileRead = idle
  if (!draft.person && active.person) {
    fileRead = idle
    if (hasContent(active)) previous.unshift(active)
  }
  const revision = draft.attachments.length === 0 ? undefined : sameBrief(active, draft) ? active.revision : crypto.randomUUID()
  return persist([{ ...draft, revision }, ...previous])
}

export function beginHomeFiles(owner?: string) {
  if (fileRead.kind === "reading" || (owner && owner !== person)) return
  if (!owner && drafts()[0].person) saveHomeDraft(blank())
  const ticket = { kind: "reading" as const }
  fileRead = ticket
  notifyDraft()
  const current = () => ticket === fileRead && (!owner || owner === person)
  return {
    current,
    finish(message?: string) {
      if (!current()) return
      fileRead = message ? { kind: "failed", message } : idle
      notifyDraft()
    },
  }
}

export function checkStoredDraft() {
  const current = loadHomeDraft()
  if (!hasContent(current)) return true
  if (homeDraftUnsaved() && !persist(drafts())) return false
  const [saved] = storedDrafts()
  return saved.person === current.person && saved.prompt === current.prompt && saved.tier === current.tier &&
    saved.revision === current.revision && sameBrief(current, saved)
}

export function hasPreviousHomeDraft(owner?: string): boolean {
  const [active, previous] = drafts()
  return !!owner && person === owner && active.person === owner && previous?.person === owner
}

export function resolveHomeDraft(owner: string, choice: "restore" | "keep"): HomeDraft {
  if (owner !== person) return blank()
  if (!hasPreviousHomeDraft(owner)) return loadHomeDraft()
  const [active, previous, ...older] = drafts()
  fileRead = idle
  persist(choice === "restore" && previous ? [previous, ...older] : [{ ...active }])
  return loadHomeDraft()
}

type SubmittedDraft = HomeDraft & { readonly tier: SurplusTier }

export function submittedDraft(submitted: SubmittedDraft): StoredDraft | undefined {
  const [current] = drafts()
  if (submitted.person !== current.person || current.person !== person || (current.tier ?? "Normal") !== submitted.tier) return
  return sameBrief(current, submitted) ? current : undefined
}

export function clearSubmittedDraft(submitted: SubmittedDraft) {
  if (fileRead.kind === "reading" || !submittedDraft(submitted)) return
  const [, ...previous] = drafts()
  fileRead = idle
  persist([blank(person), ...previous])
}

export function clearHomeDraft(): void {
  person = undefined
  fileRead = idle
  if (persist([blank()], true)) memoryDrafts = undefined
}
