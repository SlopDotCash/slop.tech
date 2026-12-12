// spec/web/index.md, "Story: Find and manage my projects"
import { useToast } from "@repo/ui"
import type { ProjectCard } from "../../lists.vibe"
import { duplicateProject } from "../../projects.vibe"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../runtime.vibe"

export function useDuplicate(runtime: AppRuntime) {
  const { toast } = useToast()
  return async (card: ProjectCard) => {
    const outcome = await attempt(runtime, duplicateProject(card.org, card.project, card.name))
    toast(outcome.kind === "failed"
      ? { title: outcome.error?.reason ?? `${card.name} was not copied. Try again.`, variant: "danger" }
      : { title: `Made ${outcome.value.name}`, variant: "success" })
  }
}
