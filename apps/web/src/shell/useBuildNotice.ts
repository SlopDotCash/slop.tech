// spec/chat/index.md, "Story: See what is running"
import { ids } from "@vc/kit"
import { rootThreadId } from "../projects.ts"
import { chatOf } from "../screens/chat/chatFrames.ts"
import { may } from "./may.ts"
import { useFrame, valueOf } from "./watches.ts"
import { studioThread, to, type Where } from "./where.ts"

export function useBuildNotice(where: Where) {
  const project = ids.parse("ProjectId", where.project?.id)
  const thread = studioThread(where) === undefined && project ? rootThreadId(project) : ids.parse("ThreadId", studioThread(where))
  const watch = project && thread && may(where.orgFrame?.role, "build") ? chatOf(where.org, project, thread) : undefined
  const frame = useFrame(where.runtime, watch, "missing")
  const active = valueOf(frame)?.threads.find((item) => item.id === thread)
  const error = active?.error || active?.checksFailed || active?.need === "Retry"
  const checked = active?.state === "review" && active.checksPassed && !active.merging && !active.conflict && !active.paused
  const pending = active?.mode === "build" && (active.state === "working" || active.state === "review" || active.merging)
  const status = error ? "Build needs attention" : checked ? "Checks passed" : pending ? "Build in progress" : undefined
  if (!project || !active || !status) return undefined
  const revision = checked ? active.buildState?.sha : undefined
  return { status, error, checked, revision, title: active.title, url: to.spine(where.org, project, "build", active.id, { revision }) }
}
