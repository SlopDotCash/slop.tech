// spec/web/index.md, "Story: Share a project and open what is shared"
import type { OrgId, ProjectId } from "@vc/kit"
import { useLive } from "../../live.ts"
import type { AppRuntime } from "../../runtime.vibe"
import { presenceOf } from "../../sharing.vibe"
import { Avatar } from "../../shell/Shell.tsx"

export function Presence({ runtime, org, project, as }: { readonly runtime: AppRuntime; readonly org: OrgId; readonly project: ProjectId; readonly as: string }) {
  const here = useLive(runtime, `presence/${project}/${as}`, () => presenceOf(org, project))
  const names = here.kind === "value" ? [...new Set(here.value.map((each) => each.name).filter((name) => name !== ""))] : []
  if (names.length === 0) return null
  return (
    <ul aria-label="Here now" className="flex -space-x-1.5">
      {names.map((name) => (
        <li key={name} title={name} className="rounded-full ring-2 ring-card">
          <Avatar name={name} />
          <span className="sr-only">{name}</span>
        </li>
      ))}
    </ul>
  )
}
