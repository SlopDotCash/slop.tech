// spec/billing/index.md, "Story: Try before paying"; spec/identity/index.md, "Story: Answer a support question"
import { freeBuildSeconds, freePromptLimit } from "@vc/billing"
import type { MeterFrame } from "../../frames.vibe"

export function FreeAllowance({ freePromptsUsed, freeSecondsUsed }: Pick<MeterFrame, "freePromptsUsed" | "freeSecondsUsed">) {
  if (freePromptsUsed === undefined || freeSecondsUsed === undefined) return null
  const left = freeBuildSeconds - freeSecondsUsed
  return <>
    <dt>Free prompts left</dt><dd className="text-right">{freePromptLimit - freePromptsUsed} of {freePromptLimit}</dd>
    <dt>Free build time left</dt><dd className="text-right">{Math.floor(left / 60)}m {left % 60}s</dd>
  </>
}
