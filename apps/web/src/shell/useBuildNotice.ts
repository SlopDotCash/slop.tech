// spec/chat/index.md, "Story: See what is running"; spec/checks/index.md, "Story: Check every change"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/hosting/index.md, "Story: Preview every change"; spec/hosting/index.md, "Story: Ship to production safely"
import { checksRunKey, ids, type ProjectId, type ThreadId } from "@vc/kit"
import { rootThreadId } from "../projects.ts"
import { canShowImport, chatOf, checksOf, closedWithoutMerge, currentChecks, followsBranch, hostingOf, projectStateOf, resolvePreview, revisionChecks, revisionSource } from "../screens/chat/chatFrames.ts"
import { designOf, designPreviews } from "../screens/design/frames.ts"
import { may } from "./may.ts"
import { refreshFrame, threadsOf, useFrame, valueOf } from "./watches.ts"
import { studioThread, to, type Where } from "./where.ts"

export function useStudioProgress(where: Where) {
  const project = where.route.shell === "project" && may(where.orgFrame?.role, "build") ? where.project?.id as ProjectId | undefined : undefined
  const selected = studioThread(where)
  const thread = selected === undefined ? project && (ids.parse("ProjectId", project) ? rootThreadId(project) : "main" as ThreadId) : ids.parse("ThreadId", selected)
  const watch = project && thread ? chatOf(where.org, project, thread) : undefined
  const frame = useFrame(where.runtime, watch, "missing")
  const active = valueOf(frame)?.threads.find((item) => !selected || item.id === thread)
  const chats = valueOf(useFrame(where.runtime, project ? threadsOf(where.org, project) : undefined, "missing"))
  const hostingWatch = project ? hostingOf(where.org, project) : undefined
  const hostingFrame = useFrame(where.runtime, hostingWatch, "missing")
  const hosting = valueOf(hostingFrame)
  const designOpen = where.route.place === "design"
  const review = valueOf(useFrame(where.runtime, project && designOpen ? designOf(where.org, project) : undefined, "missing"))
  const resolved = frame.kind === "value" || (frame.kind === "failed" && frame.trouble === "missing")
  const importing = watch && project && resolved && canShowImport(active, selected)
  const followBranch = followsBranch(active)
  const projectInfo = valueOf(useFrame(where.runtime, project && (importing || (followBranch && active?.checksPassed))
    ? projectStateOf(where.org, project) : undefined, "missing"))
  const details = importing ? projectInfo : undefined
  const source = revisionSource(active, selected, details)
  const run = watch && project && thread
    ? followBranch && active ? checksOf(where.org, project, thread, active, true) : revisionChecks(where.org, project, source)
    : undefined
  const previewRun = project && thread && active && hosting?.previews.some((entry) =>
    entry.threadId === active.id && (entry.lastGood || entry.state === "Failed" || entry.state === "Lapsed" || entry.state === "NeedsLink"))
    ? checksOf(where.org, project, thread, active, false) : undefined
  const checkFrame = useFrame(where.runtime, run, "missing")
  const checks = currentChecks(active, valueOf(checkFrame), source, followBranch)
  const previewChecks = currentChecks(active, valueOf(useFrame(where.runtime, previewRun, "missing")), undefined)
  const result = checks?.result
  const build = active?.buildState
  const changed = followBranch && !!run && checks?.sha !== build?.sha
  const preparingRetry = active?.state === "working" && (active.agents ?? 0) > 0 &&
    build?.branch === `thread/${active.id}` && !!build.sha && (build.threadSha ?? build.sha) === build.sha &&
    ((build.phase === "provisioning" && !build.runKey) ||
      (build.phase === "writing" && build.repairable && build.runKey === checksRunKey(`refs/heads/${build.branch}`, build.sha)))
  const verifying = followBranch && !changed && (result === "Running" ||
    (result === "Passed" && (build?.phase === "checking" || build?.phase === "previewing")))
  const checking = active?.mode === "build" && active.workerGoal === undefined && !active.paused && !active.stopped &&
    !active.setAside && !active.starterLeft && (preparingRetry || verifying)
  const reviewError = Boolean(details?.importError || (!closedWithoutMerge(active) && (active?.error || build?.mergeError ||
    build?.developError || build?.phase === "failed" || active?.conflict || active?.checksFailed || active?.need === "Retry")))
  const reviewed = !reviewError && active?.state === "review" && active.checksPassed && !build?.developing && !active.merging && !active.paused
  const unavailable = checkFrame.kind === "failed" && checkFrame.trouble === "broken"
  const error = unavailable || result === "Failed" || result === "Cancelled" || (!changed && reviewError)
  const checked = !error && (source || changed ? result === "Passed" : reviewed && (!run || result === "Passed"))
  const pending = run || (details?.importRepo && details.phase === "Provisioning")
    || (active?.mode === "build" && (active.state === "working" || active.state === "review" || active.merging))
  const status = unavailable ? "Check results unavailable" : result === "Cancelled" ? "Checks cancelled"
    : error ? "Build needs attention" : checked ? "Checks passed" : pending ? "Build in progress" : undefined
  const revision = source?.sha ?? (followBranch ? checks?.sha : checked ? build?.sha : undefined)
  const title = active?.title || where.project?.name || details?.name
  const notice = project && status ? { status, error, checked, title, url: to.spine(where.org, project, "build", importing ? undefined : thread, { revision }) } : undefined
  const hasChat = (active && active.state !== "unstarted") || chats?.threads.some((item) => item.state !== "unstarted")
  const reviewing = designOpen && where.route.query.get("view") !== "edit"
  const reviewLink = reviewing && where.route.query.has("view")
  const design = designPreviews(hosting).some((preview) => reviewing || !selected || selected === preview.threadId)
  const preview = active && resolvePreview(active, previewRun ? previewChecks : !changed && followBranch ? checks : undefined, hosting)
  const recoverable = preview && (("previous" in preview && preview.previous) ||
    (reviewed && previewChecks?.result === "Passed" && (preview.state === "Failed" || preview.state === "Lapsed" || preview.state === "NeedsLink")))
  const release = hosting?.checkedMain || (hosting?.production ?? 0) > 0 || (checked && source?.ref === "refs/heads/main")
  const merge = checked && followBranch && !changed && !active?.starterLeft && preview?.state === "Live"
    && projectInfo?.phase === "Active" && projectInfo.mirrored !== undefined ? projectInfo.mirrored ? "on GitHub" : "in Build" : undefined
  const retryHosting = hostingWatch && hostingFrame.kind === "failed" && hostingFrame.trouble === "broken"
    ? () => refreshFrame(where.runtime, hostingWatch) : undefined
  const blocked = {
    chat: undefined,
    prd: hasChat ? undefined : "Send a message in Chat to start a plan.",
    design: design || recoverable || reviewLink || review?.share.on ? undefined
      : retryHosting ? "Could not check preview availability." : "Design opens when your preview is ready.",
    build: design || recoverable || checking || (retryHosting && checked) || active?.merged || details?.importRepo || error || release || changed ? undefined : "Build opens when your design is ready.",
    ship: release ? undefined : retryHosting ? "Could not check whether the app is ready to publish."
      : unavailable ? "Could not load check results. Review the build before publishing."
      : merge ? `Review the preview, then merge ${merge}. Publish opens when checks pass on main.`
      : "Publish opens when checks pass on main.",
  }
  return { notice: blocked.build ? undefined : notice, blocked, retryHosting }
}

export type StudioProgress = ReturnType<typeof useStudioProgress>
