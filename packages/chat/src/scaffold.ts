// spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: Decide what waits on me"
import { Option, Schema } from "effect"
import type { Mode } from "../gen/chat.ts"
import type { PromptAttachment } from "./attachments.ts"

export type ThreadTurnRole = "user" | "assistant" | "system"
export type ThreadTurnKind = "message" | "ack" | "progress" | "question" | "summary" | "error"
export type ThreadTurnAction = "startThread" | "steer" | "answer" | "addToGoal" | "merge"

export interface ThreadTurn {
  readonly seq: number
  readonly id: string
  readonly clientId?: string
  readonly role: ThreadTurnRole
  readonly kind: ThreadTurnKind
  readonly action?: ThreadTurnAction
  readonly mode?: Mode
  readonly text: string
  readonly attachments: ReadonlyArray<PromptAttachment>
  readonly createdAt: number
  readonly previewUrl?: string
  readonly diffSummary?: string
}

export type ThreadBuildStepId = "provision" | "container" | "code" | "checks" | "preview"
export type ThreadBuildStepStatus = "pending" | "running" | "done" | "failed"

export interface ThreadBuildStep {
  readonly id: ThreadBuildStepId
  readonly label: string
  readonly status: ThreadBuildStepStatus
  readonly detail?: string
  readonly startedAt?: number
  readonly finishedAt?: number
}

export interface ThreadDiffFile {
  readonly path: string
  readonly additions: number
  readonly deletions: number
  readonly patch: string
}

export type ThreadBuildPhase =
  | "idle"
  | "provisioning"
  | "container"
  | "writing"
  | "checking"
  | "previewing"
  | "ready"
  | "waiting"
  | "failed"
  | "done"

export interface ThreadBuildState {
  readonly phase: ThreadBuildPhase
  readonly currentStep: string
  readonly steps: ReadonlyArray<ThreadBuildStep>
  readonly containerId?: string
  readonly sandboxId?: string
  readonly branch?: string
  readonly sha?: string
  readonly diffFiles?: ReadonlyArray<ThreadDiffFile>
  readonly diff?: string
  readonly previewUrl?: string
  readonly error?: string
  readonly updatedAt: number
}

const AppFile = Schema.Struct({ path: Schema.NonEmptyString, content: Schema.String })
const GeneratedApp = Schema.fromJsonString(Schema.Struct({
  summary: Schema.optional(Schema.String),
  question: Schema.optional(Schema.String),
  files: Schema.optional(Schema.Array(AppFile)),
}))

export type GeneratedAppFile = typeof AppFile.Type

export type ParsedCodePlan =
  | { readonly kind: "question"; readonly text: string }
  | { readonly kind: "changes"; readonly summary: string; readonly files: ReadonlyArray<GeneratedAppFile> }

/** @throws {never} */
export function deriveThreadTitle(prompt: string | undefined, fallback = "New thread"): string {
  const cleaned = (prompt ?? "").replace(/\s+/g, " ").trim()
  if (cleaned === "") return fallback
  const stripped = cleaned.replace(/^(?:(?:build|create|make|write)\s+(?:me\s+)?)?(?:a\s+|an\s+)?/i, "").trim()
  const base = stripped === "" ? cleaned : stripped
  const capitalized = base.charAt(0).toUpperCase() + base.slice(1)
  return capitalized.length <= 60 ? capitalized : `${capitalized.slice(0, 57).trimEnd()}...`
}

/** @throws {never} */
export function defaultBuildSteps(): ReadonlyArray<ThreadBuildStep> {
  return [
    { id: "provision", label: "Provision workspace", status: "pending" },
    { id: "container", label: "Start container", status: "pending" },
    { id: "code", label: "Write code", status: "pending" },
    { id: "checks", label: "Submit for checks", status: "pending" },
    { id: "preview", label: "Prepare preview", status: "pending" },
  ]
}

/** @throws {never} */
export function idleBuildState(now: number, branch?: string): ThreadBuildState {
  return {
    phase: "idle",
    currentStep: "Ready",
    steps: defaultBuildSteps(),
    ...(branch === undefined ? {} : { branch }),
    updatedAt: now,
  }
}

/** @throws {never} */
export function startingBuildState(now: number, branch: string, mode: Mode): ThreadBuildState {
  if (mode === "Plan") {
    return {
      phase: "writing",
      currentStep: "Drafting implementation plan",
      steps: [
        { id: "provision", label: "Provision workspace", status: "done", startedAt: now, finishedAt: now },
        { id: "container", label: "Start container", status: "pending" },
        { id: "code", label: "Draft plan", status: "running", startedAt: now },
        { id: "checks", label: "Submit for checks", status: "pending" },
        { id: "preview", label: "Prepare preview", status: "pending" },
      ],
      branch,
      updatedAt: now,
    }
  }
  return {
    phase: "provisioning",
    currentStep: "Provisioning workspace",
    steps: [
      { id: "provision", label: "Provision workspace", status: "running", startedAt: now },
      { id: "container", label: "Start container", status: "pending" },
      { id: "code", label: "Write code", status: "pending" },
      { id: "checks", label: "Submit for checks", status: "pending" },
      { id: "preview", label: "Prepare preview", status: "pending" },
    ],
    branch,
    updatedAt: now,
  }
}

/** @throws {never} */
export function updateBuildStep(
  state: ThreadBuildState,
  id: ThreadBuildStepId,
  patch: Partial<Omit<ThreadBuildStep, "id">>,
): ReadonlyArray<ThreadBuildStep> {
  return state.steps.map((step) => (step.id === id ? { ...step, ...patch } : step))
}

/** @throws {never} */
export function chatSystemPrompt(mode: Mode): string {
  if (mode === "Plan") {
    return [
      "You are the VibeCloud project coordinator in Plan mode.",
      "Draft a concise, actionable implementation plan with clear milestones and end with a short confirmation question so the user can approve or adjust before building.",
      "Keep the response focused and under 250 words.",
    ].join(" ")
  }
  return [
    "You are the VibeCloud project coordinator in Build mode.",
    "Respond ONLY with a valid JSON object matching this exact schema:",
    '{"summary":"concise summary of changes","question":"optional clarifying question if blocked","files":[{"path":"index.html","content":"..."}]}',
    "Return a question with no files only if blocked. Otherwise omit question.",
    "Generate complete, runnable web application files. Include a standalone index.html with inline styles and scripts for the isolated preview, and the project source. Keep the preview in sync with follow-up changes.",
    "The preview is sandboxed. Use in-memory storage when browser storage is unavailable.",
    "Use relative POSIX paths without leading slash or '..'. Include every created or modified file in full.",
  ].join(" ")
}

function isSafeFilePath(value: string): boolean {
  const trimmed = value.trim()
  if (trimmed !== value || trimmed === "" || Object.hasOwn(Object.prototype, trimmed) || trimmed.startsWith("/") || trimmed.includes("..") || trimmed.includes("\\")) return false
  if (trimmed.split("/").some((part) => part === "." || part.toLowerCase() === ".git")) return false
  return /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/.test(trimmed)
}

/** @throws {never} */
export function parseGeneratedApp(rawText: string): ParsedCodePlan | undefined {
  const text = rawText.trim()
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text)
  const decoded = Schema.decodeUnknownOption(GeneratedApp)(fenced?.[1] ?? text)
  if (Option.isNone(decoded)) return undefined
  const { files = [], summary, question } = decoded.value
  if (question?.trim()) return files.length === 0 ? { kind: "question", text: question.trim() } : undefined
  if (!files.some((file) => file.content.trim() !== "")) return undefined
  const paths = new Set<string>()
  for (const { path } of files) {
    if (!isSafeFilePath(path) || paths.has(path)) return undefined
    paths.add(path)
  }
  return { kind: "changes", summary: summary?.trim() || "Submitted the requested changes for checks.", files }
}

/** @throws {never} */
export function computeUnifiedDiff(
  previous: Readonly<Record<string, string>>,
  next: Readonly<Record<string, string>>,
): { readonly diffFiles: ReadonlyArray<ThreadDiffFile>; readonly diff: string; readonly diffSummary: string } {
  const allPaths = [...new Set([...Object.keys(previous), ...Object.keys(next)])].sort((a, b) => a.localeCompare(b, "en"))
  const diffFiles: Array<ThreadDiffFile> = []
  let totalAdditions = 0
  let totalDeletions = 0

  for (const filePath of allPaths) {
    const prevContent = previous[filePath]
    const nextContent = next[filePath]
    if (prevContent === nextContent) continue
    const prevLines = prevContent === undefined ? [] : prevContent.replace(/\n$/, "").split("\n")
    const nextLines = nextContent === undefined ? [] : nextContent.replace(/\n$/, "").split("\n")
    let prefix = 0
    while (prefix < prevLines.length && prefix < nextLines.length && prevLines[prefix] === nextLines[prefix]) {
      prefix += 1
    }
    let suffix = 0
    while (
      suffix < prevLines.length - prefix
      && suffix < nextLines.length - prefix
      && prevLines[prevLines.length - 1 - suffix] === nextLines[nextLines.length - 1 - suffix]
    ) {
      suffix += 1
    }
    const removed = prevLines.slice(prefix, prevLines.length - suffix)
    const added = nextLines.slice(prefix, nextLines.length - suffix)
    const additions = added.length
    const deletions = removed.length
    totalAdditions += additions
    totalDeletions += deletions

    const headerBefore = prevContent === undefined ? "/dev/null" : `a/${filePath}`
    const headerAfter = nextContent === undefined ? "/dev/null" : `b/${filePath}`
    const ctxStart = Math.max(0, prefix - 2)
    const ctxEndBefore = Math.min(prevLines.length, prevLines.length - suffix + 2)
    const ctxEndAfter = Math.min(nextLines.length, nextLines.length - suffix + 2)
    const hunkLines: Array<string> = [
      `--- ${headerBefore}`,
      `+++ ${headerAfter}`,
      `@@ -${ctxStart + 1},${Math.max(0, ctxEndBefore - ctxStart)} +${ctxStart + 1},${Math.max(0, ctxEndAfter - ctxStart)} @@`,
    ]
    for (let i = ctxStart; i < prefix; i += 1) hunkLines.push(` ${prevLines[i] ?? ""}`)
    for (const line of removed) hunkLines.push(`-${line}`)
    for (const line of added) hunkLines.push(`+${line}`)
    const tailStart = prevLines.length - suffix
    for (let i = tailStart; i < ctxEndBefore; i += 1) hunkLines.push(` ${prevLines[i] ?? ""}`)
    diffFiles.push({ path: filePath, additions, deletions, patch: hunkLines.join("\n") })
  }

  const diff = diffFiles.map((file) => file.patch).join("\n\n")
  const diffSummary = diffFiles.length === 0
    ? "No file changes"
    : `${diffFiles.length} ${diffFiles.length === 1 ? "file" : "files"} changed (+${totalAdditions} / -${totalDeletions})`
  return { diffFiles, diff, diffSummary }
}

function singleDashSlug(raw: string, fallback: string, maxLen: number): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "")
  return (cleaned || fallback).slice(0, maxLen).replace(/-+$/, "") || fallback
}

/** @throws {never} */
export function previewUrlFor(org: string, project: string, threadNum: number, previewDomain: string): string {
  const domain = previewDomain.trim().toLowerCase() || "preview.slop.tech"
  const orgSlug = singleDashSlug(org.replace(/^org_/, ""), "org", 20)
  const projectSlug = singleDashSlug(project.replace(/^prj_/, ""), "app", 20)
  return `https://${orgSlug}--${projectSlug}--t${threadNum}.${domain}`
}
