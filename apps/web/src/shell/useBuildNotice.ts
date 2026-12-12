// spec/chat/index.md, "Story: See what is running"; spec/checks/index.md, "Story: Check every change"; spec/projects/index.md, "Story: Start a project from a prompt"
import { ids } from "@vc/kit"
import { rootThreadId } from "../projects.ts"
import { canShowImport, chatOf, currentChecks, projectStateOf, revisionChecks, revisionSource } from "../screens/chat/chatFrames.ts"
import { may } from "./may.ts"
import { useFrame, valueOf } from "./watches.ts"
import { studioThread, to, type Where } from "./where.ts"

export function useBuildNotice(where: Where) {
  const project = ids.parse("ProjectId", where.project?.id)
  const selected = studioThread(where)
  const thread = selected === undefined && project ? rootThreadId(project) : ids.parse("ThreadId", selected)
  const watch = project && thread && may(where.orgFrame?.role, "build") ? chatOf(where.org, project, thread) : undefined
  const frame = useFrame(where.runtime, watch, "missing")
  const active = valueOf(frame)?.threads.find((item) => item.id === thread)
  const resolved = frame.kind === "value" || (frame.kind === "failed" && frame.trouble === "missing")
  const importing = watch && project && resolved && canShowImport(active, selected)
  const details = valueOf(useFrame(where.runtime, importing ? projectStateOf(where.org, project) : undefined, "missing"))
  const source = revisionSource(active, selected, details)
  const run = watch && project ? revisionChecks(where.org, project, source) : undefined
  const result = currentChecks(active, valueOf(useFrame(where.runtime, run, "missing")), source)?.result
  const error = Boolean(details?.importError || active?.error || active?.buildState?.mergeError || active?.checksFailed
    || active?.need === "Retry" || result === "Failed" || result === "Cancelled")
  const checked = !error && (source ? result === "Passed"
    : active?.state === "review" && active.checksPassed && !active.merging && !active.conflict && !active.paused)
  const pending = run || (details?.importRepo && details.phase === "Provisioning")
    || (active?.mode === "build" && (active.state === "working" || active.state === "review" || active.merging))
  const status = error ? "Build needs attention" : checked ? "Checks passed" : pending ? "Build in progress" : undefined
  if (!project || !status) return undefined
  const revision = source?.sha ?? (checked ? active?.buildState?.sha : undefined)
  const title = active?.title || where.project?.name || details?.name
  return { status, error, checked, revision, title, url: to.spine(where.org, project, "build", importing ? undefined : thread, { revision }) }
}
