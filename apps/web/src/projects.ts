// spec/projects/index.md, "Story: Start a project from a prompt"; spec/chat/index.md, "Story: Talk to one chat per project"
import { ids, type OrgId, type ProjectId, type Reply, type ThreadId, type ToolError } from "@vc/kit"
import { type PromptAttachment, toAttachmentInput } from "./attachments.ts"
import { seedProject } from "./lists.vibe"
import { attempt, type Outcome } from "./run.ts"
import type { AppRuntime } from "./shell/watches.ts"
import { callTool } from "./transport.vibe"

export type CreateSource = "prompt" | "template" | "github"
export type ProjectOrigin = "Prompted" | "Named" | "Imported"

export const originOf = (source: CreateSource): ProjectOrigin =>
  source === "prompt" ? "Prompted" : source === "github" ? "Imported" : "Named"

export const rootThreadId = (projectId: string): ThreadId =>
  (ids.parse("ProjectId", projectId) ? `thr_${projectId.slice(4)}` : "root") as ThreadId

export const projectNameFromPrompt = (
  prompt: string,
  attachments: ReadonlyArray<PromptAttachment> = [],
): string => {
  const trimmed = prompt.trim()
  if (trimmed) return trimmed.split(/\s+/).slice(0, 4).join(" ")
  return attachments[0]?.name.replace(/\.[^.]+$/, "") || "New project"
}

export const toolErrorMessage = (error: ToolError | undefined, fallback: string): string => {
  if (error === undefined) return fallback
  if (error.kind === "NotAnInput") return error.issues || fallback
  if (error.kind === "NotPermitted") {
    return error.needs === "a session"
      ? "Sign in again to continue."
      : "You do not have permission to do that in this organization."
  }
  if (error.kind === "NoLease") {
    return "Builds are currently paused. Check your wallet or spend limit and try again."
  }
  if (error.kind === "NeedsBrowser") {
    return "Approve this action in your browser to continue."
  }
  return fallback
}

export const replyFailureMessage = (
  outcome: Outcome<Reply, ToolError>,
  fallback: string,
): string | undefined => {
  if (outcome.kind === "failed") return toolErrorMessage(outcome.error, fallback)
  if (outcome.value.kind === "refused") return toolErrorMessage(outcome.value.why, fallback)
  return undefined
}

export interface CreateProjectRequest {
  readonly org: OrgId
  readonly source: CreateSource
  readonly name?: string
  readonly prompt?: string
  readonly template?: string
  readonly repoUrl?: string
  readonly attachments?: ReadonlyArray<PromptAttachment>
}

export type CreateProjectOutcome =
  | { readonly ok: true; readonly id: ProjectId; readonly name: string; readonly threadStarted: boolean; readonly threadError?: string }
  | { readonly ok: false; readonly message: string }

export async function createProjectAndThread(
  runtime: AppRuntime,
  request: CreateProjectRequest,
): Promise<CreateProjectOutcome> {
  const attachments = request.attachments ?? []
  const trimmedPrompt = request.prompt?.trim() ?? ""
  const cleanName = request.name?.trim()
    || (request.source === "prompt"
      ? projectNameFromPrompt(trimmedPrompt, attachments)
      : request.source === "github"
        ? request.repoUrl?.trim().split("/").pop() || "Imported project"
        : request.template || "New project")
  const project = ids.make("ProjectId")
  const promptForCreate = request.source === "prompt"
    ? trimmedPrompt || (attachments.length > 0 ? `Attached ${attachments.map((item) => item.name).join(", ")}` : undefined)
    : undefined
  const importRepo = request.source === "github" ? request.repoUrl?.trim() || undefined : undefined
  const created = await attempt(runtime, callTool("projects_create", {
    org: request.org,
    project,
    origin: originOf(request.source),
    name: cleanName,
    ...(promptForCreate ? { prompt: promptForCreate } : {}),
    ...(importRepo ? { importRepo } : {}),
  }))
  const failure = replyFailureMessage(created, "Could not start the project. Try again.")
  if (failure !== undefined) return { ok: false, message: failure }

  let threadStarted = false
  let threadError: string | undefined
  if (trimmedPrompt || attachments.length > 0) {
    const payload = attachments.map(toAttachmentInput)
    const started = await attempt(runtime, callTool("chat_startThread", {
      org: request.org,
      project,
      thread: rootThreadId(project),
      mode: "build",
      ...(trimmedPrompt ? { prompt: trimmedPrompt, message: trimmedPrompt } : {}),
      ...(payload.length > 0 ? { attachments: payload } : {}),
    }))
    threadStarted = started.kind === "ok" && started.value.kind === "done"
    if (!threadStarted) {
      threadError = replyFailureMessage(started, "Your project was created, but the initial build thread could not start. Send your prompt below to try again.")
    }
  }
  seedProject(request.org, { id: project, name: cleanName, running: threadStarted ? 1 : 0, waiting: 0 })
  return { ok: true, id: project, name: cleanName, threadStarted, ...(threadError === undefined ? {} : { threadError }) }
}
