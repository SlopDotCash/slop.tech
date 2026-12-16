// spec/projects/index.md, "Story: Start a project from a prompt"; spec/web/index.md, "The owner can queue messages while a project is being set up"
import type { OrgId, ProjectId } from "@vc/kit"
import { partsNeeded } from "../../../gen/projects.ts"
import { useLive } from "../../live.ts"
import type { AppRuntime } from "../../runtime.vibe"
import { setupProgress } from "../../sharing.vibe"

export function SetupProgress({ runtime, org, project }: { readonly runtime: AppRuntime; readonly org: OrgId; readonly project: ProjectId }) {
  const setup = useLive(runtime, `setup/${org}/${project}`, () => setupProgress(org, project))
  return <span role="status">{setup.kind === "value" && setup.value !== undefined ? `Setting up · ${setup.value} of ${partsNeeded}` : "Setting up"}</span>
}
