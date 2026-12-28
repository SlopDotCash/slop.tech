// spec/web/index.md, "Story: Share a project and open what is shared"
import type { OrgId, ProjectId } from "@vc/kit"
import { useLive } from "../../live.ts"
import type { AppRuntime } from "../../runtime.vibe"
import { presenceOf } from "../../sharing.vibe"
import { Avatar } from "../../shell/Shell.tsx"

const shownAtMost = 3

export function Presence({ runtime, org, project, as }: { readonly runtime: AppRuntime; readonly org: OrgId; readonly project: ProjectId; readonly as: string }) {
  const here = useLive(runtime, `presence/${project}/${as}`, () => presenceOf(org, project))
  const others = here.kind === "value" ? here.value.filter((each) => each.name !== "" && (each.kind === "Person" ? each.person !== as : !(each.kind === "Visitor" && each.self))) : []
  const people = [...new Map(others.map((each) => [each.kind === "Person" ? `person:${each.person}` : each.kind === "Visitor" ? `visitor:${each.spot}` : `someone:${each.name}`, each.name])).entries()]
  if (people.length === 0) return null
  const more = people.length - shownAtMost
  return (
    <ul aria-label="Here now" className="flex -space-x-1.5">
      {people.slice(0, shownAtMost).map(([key, name]) => (
        <li key={key} title={name} className="rounded-full ring-2 ring-card">
          <Avatar name={name} />
          <span className="sr-only">{name}</span>
        </li>
      ))}
      {more > 0 ? <li title={`${more} more`} className="flex size-7 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground ring-2 ring-card">{`+${more}`}</li> : null}
    </ul>
  )
}
