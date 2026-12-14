// spec/chat/index.md, "Story: See what is running"; spec/checks/index.md, "Story: Check every change"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/hosting/index.md, "Story: Preview every change"; spec/hosting/index.md, "Story: Ship to production safely"
import { ids, type ProjectId, type ThreadId } from "@vc/kit"
import { rootThreadId } from "../projects.ts"
import { canShowImport, chatOf, checksOf, currentChecks, hostingOf, projectStateOf, resolvePreview, revisionChecks, revisionSource } from "../screens/chat/chatFrames.ts"
import { designOf, designPreviews } from "../screens/design/frames.ts"
import { may } from "./may.ts"
import { threadsOf, useFrame, valueOf } from "./watches.ts"
import { studioThread, to, type Where } from "./where.ts"

export function useStudioProgress(where: Where) {
  const project = where.route.shell === "project" && may(where.orgFrame?.role, "build") ? where.project?.id as ProjectId | undefined : undefined
  const selected = studioThread(where)
  const thread = selected === undefined ? project && (ids.parse("ProjectId", project) ? rootThreadId(project) : "main" as ThreadId) : ids.parse("ThreadId", selected)
  const watch = project && thread ? chatOf(where.org, project, thread) : undefined
  const frame = useFrame(where.runtime, watch, "missing")
  const active = valueOf(frame)?.threads.find((item) => !selected || item.id === thread)
  const chats = valueOf(useFrame(where.runtime, project ? threadsOf(where.org, project) : undefined, "missing"))
  const hosting = valueOf(useFrame(where.runtime, project ? hostingOf(where.org, project) : undefined, "missing"))
  const designOpen = where.route.place === "design"
  const review = valueOf(useFrame(where.runtime, project && designOpen ? designOf(where.org, project) : undefined, "missing"))
  const resolved = frame.kind === "value" || (frame.kind === "failed" && frame.trouble === "missing")
  const importing = watch && project && resolved && canShowImport(active, selected)
  const details = valueOf(useFrame(where.runtime, importing ? projectStateOf(where.org, project) : undefined, "missing"))
  const source = revisionSource(active, selected, details)
  const run = watch && project ? revisionChecks(where.org, project, source) : undefined
  const previewRun = project && thread && active && hosting?.previews.some((entry) =>
    entry.threadId === active.id && (entry.lastGood || entry.state === "Failed" || entry.state === "Lapsed"))
    ? checksOf(where.org, project, thread, active) : undefined
  const checks = currentChecks(active, valueOf(useFrame(where.runtime, run ?? previewRun, "missing")), source)
  const result = checks?.result
  const build = active?.buildState
  const error = Boolean(details?.importError || active?.error || build?.mergeError || build?.developError || build?.phase === "failed" ||
    active?.conflict || active?.checksFailed
    || active?.need === "Retry" || result === "Failed" || result === "Cancelled")
  const checked = !error && (source ? result === "Passed"
    : active?.state === "review" && active.checksPassed && !build?.developing && !active.merging && !active.paused)
  const pending = run || (details?.importRepo && details.phase === "Provisioning")
    || (active?.mode === "build" && (active.state === "working" || active.state === "review" || active.merging))
  const status = error ? "Build needs attention" : checked ? "Checks passed" : pending ? "Build in progress" : undefined
  const revision = source?.sha ?? (checked ? build?.sha : undefined)
  const title = active?.title || where.project?.name || details?.name
  const notice = project && status ? { status, error, checked, title, url: to.spine(where.org, project, "build", importing ? undefined : thread, { revision }) } : undefined
  const hasChat = (active && active.state !== "unstarted") || chats?.threads.some((item) => item.state !== "unstarted")
  const reviewing = designOpen && where.route.query.get("view") !== "edit"
  const reviewLink = reviewing && where.route.query.has("view")
  const design = designPreviews(hosting).some((preview) => reviewing || !selected || selected === preview.threadId)
  const preview = active && resolvePreview(active, run ? undefined : checks, hosting)
  const recoverable = preview && (("previous" in preview && preview.previous) ||
    (checked && checks?.result === "Passed" && (preview.state === "Failed" || preview.state === "Lapsed")))
  const release = hosting?.checkedMain || (hosting?.production ?? 0) > 0 || (checked && source?.ref === "refs/heads/main")
  const blocked = {
    chat: undefined,
    prd: hasChat ? undefined : "Send a message in Chat to start a plan.",
    design: design || recoverable || reviewLink || review?.share.on ? undefined : "Design opens when your preview is ready.",
    build: design || recoverable || active?.merged || details?.importRepo || error || release ? undefined : "Build opens when your design is ready.",
    ship: release ? undefined : "Publish opens after your build passes checks.",
  }
  return { notice: blocked.build ? undefined : notice, blocked }
}

export type StudioProgress = ReturnType<typeof useStudioProgress>
