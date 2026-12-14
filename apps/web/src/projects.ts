// spec/projects/index.md, "Story: Start a project from a prompt"; spec/chat/index.md, "Story: Talk to one chat per project"
import { ids, publicGitHubRepo, type ApiChecks, type OrgId, type PersonId, type ProjectId, type Reply, type SurplusTier, type ThreadId, type ToolError } from "@vc/kit"
import { draftOwner, type PromptAttachment, toAttachmentInput } from "./attachments.ts"
import { beginLaunch, finishLaunch, resolveFiles } from "./drafts.vibe"
import { seedProject } from "./lists.vibe"
import { attempt, type Outcome } from "./run.ts"
import type { AppRuntime } from "./shell/watches.ts"
import { launchTool } from "./transport.vibe"

export type CreateSource = "prompt" | "github"
export type ProjectOrigin = "Prompted" | "Named" | "Imported"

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
    return "Check your trial or subscription, balance and spending limits in Billing."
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

export const confirmedRefusal = (outcome: Outcome<Reply, ToolError>) =>
  outcome.kind === "ok" && outcome.value.kind === "refused" &&
  outcome.value.why.kind !== "Rejected" && outcome.value.why.kind !== "NotAnInput"

export interface CreateProjectRequest {
  readonly person: PersonId
  readonly org: OrgId
  readonly source: CreateSource
  readonly name?: string
  readonly prompt?: string
  readonly tier?: SurplusTier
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
  const changed = { ok: false, message: "Your account changed. Reload and try again." } satisfies CreateProjectOutcome
  if (draftOwner() !== request.person) return changed
  const importRepo = request.source === "github" ? publicGitHubRepo(request.repoUrl ?? "") : undefined
  if (request.source === "github" && !importRepo) {
    return { ok: false, message: "Enter a public GitHub repository URL or owner/repository." }
  }
  const loaded = await attempt(runtime, resolveFiles(request.attachments ?? []))
  if (draftOwner() !== request.person) return changed
  if (loaded.kind === "failed") return { ok: false, message: loaded.error ?? "Could not load your draft files. Reattach them to continue." }
  const attachments = loaded.value
  const trimmedPrompt = request.prompt?.trim() ?? ""
  const cleanName = request.name?.trim()
    || (request.source === "prompt"
      ? projectNameFromPrompt(trimmedPrompt, attachments)
      : importRepo?.split("/").pop() || "Imported project")
  const promptForCreate = request.source === "prompt"
    ? trimmedPrompt || (attachments.length > 0 ? `Attached ${attachments.map((item) => item.name).join(", ")}` : undefined)
    : undefined
  const origin: ProjectOrigin = importRepo ? "Imported" : promptForCreate ? "Prompted" : "Named"
  const fields = {
    org: request.org,
    origin,
    name: cleanName,
    ...(promptForCreate ? { prompt: promptForCreate } : {}),
    ...(importRepo ? { importRepo } : {}),
  }
  const launch = await attempt(runtime, beginLaunch(request.person, request.org, JSON.stringify([fields, trimmedPrompt, request.tier ?? "Normal"]), attachments))
  if (draftOwner() !== request.person) return changed
  if (launch.kind !== "ok") return { ok: false, message: launch.error ?? "Could not save this project submission. Try again." }
  const { project, createId, startId, key } = launch.value
  const created = await attempt(runtime, launchTool(request.person, "projects_create", { ...fields, project }, createId))
  if (draftOwner() !== request.person) return changed
  const failure = replyFailureMessage(created, "Could not start the project. Try again.")
  if (created.kind !== "ok" || created.value.kind !== "done") return { ok: false, message: failure ?? "Project creation is still unconfirmed." }

  let threadStarted = false
  let threadError: string | undefined
  if (trimmedPrompt || attachments.length > 0) {
    const payload = attachments.map(toAttachmentInput)
    const started = await attempt(runtime, launchTool(request.person, "chat_startThread", {
      org: request.org,
      project,
      thread: rootThreadId(project),
      clientId: startId,
      mode: "plan",
      tier: request.tier ?? "Normal",
      ...(trimmedPrompt ? { prompt: trimmedPrompt, message: trimmedPrompt } : {}),
      attachments: payload,
    }, startId))
    if (draftOwner() !== request.person) return changed
    threadStarted = started.kind === "ok" && started.value.kind === "done"
    if (!threadStarted) {
      if (!confirmedRefusal(started)) {
        const message = "Project created. Could not confirm your first message. Retry without changing the draft to check the same request."
        return { ok: false, message: replyFailureMessage(started, message) ?? message }
      }
      const message = "Your project was created, but the initial build thread could not start. Send your prompt below to try again."
      threadError = replyFailureMessage(started, message) ?? message
    }
  }
  await attempt(runtime, finishLaunch(key))
  if (draftOwner() !== request.person) return changed
  seedProject(request.person, request.org, { id: project, name: cleanName, ...(importRepo ? { settingUp: 0 } : {}), running: threadStarted ? 1 : 0, waiting: 0 })
  return { ok: true, id: project, name: cleanName, threadStarted, ...(threadError === undefined ? {} : { threadError }) }
}

export async function approvePlan(runtime: AppRuntime, person: PersonId, target: { readonly org: OrgId; readonly project: ProjectId; readonly thread: string; readonly tier?: SurplusTier; readonly expectedPlan?: string; readonly expectedChecks?: typeof ApiChecks.Type }) {
  if (!target.expectedPlan?.trim()) return "Review a plan before building."
  const message = "Approved — proceed with building this plan."
  const answer = await attempt(runtime, launchTool(person, "chat_answer", { ...target, approvePlan: true, answer: message, message, attachments: [] }, ids.make("IdemKey")))
  if (answer.kind !== "ok" || answer.value.kind !== "done") return replyFailureMessage(answer, "Could not start the build") ?? "Check Chat before trying again"
  return undefined
}
