// spec/billing/index.md, "Each paid builder includes generation and shared infrastructure credit"
import { Button } from "@repo/ui"
import { freeBuildSeconds, freePromptLimit, hourSeconds } from "@vc/billing"
import { Stream } from "effect"
import { type ReactNode, useState } from "react"
import { quoteExpiredAt } from "../../frames.vibe"
import { Link } from "../../Link.tsx"
import { useLive } from "../../live.ts"
import { generationAccess } from "../../session.vibe"
import { to, type Where } from "../../shell/where.ts"

export function GenerationStatus({ where, compact, whenCovered }: { readonly where: Where; readonly compact?: boolean; readonly whenCovered?: ReactNode }) {
  const { runtime, viewer, org } = where
  const [retry, setRetry] = useState(0)
  const result = useLive(runtime, `generation/${viewer.id}/${org}/${retry}`, () => generationAccess(viewer.id, org))
  const access = result.kind === "value" ? result.value : undefined
  const through = access?.kind === "included" ? access.through : undefined
  const expiry = useLive(runtime, `generation-expiry/${through}`, () =>
    through === undefined ? Stream.empty : quoteExpiredAt(through))
  const owner = where.orgFrame?.role === "Owner"
  const status = result.kind === "waiting" || access === null ? "checking" :
    expiry.kind !== "waiting" ? "unavailable" : access?.kind ?? "unavailable"
  const messages = {
    checking: "Checking generation access…",
    unavailable: "Could not verify generation access.",
    trial: `Free includes ${freePromptLimit} prompts and ${freeBuildSeconds / hourSeconds} hours of machine builds.`,
    promptLimit: `All ${freePromptLimit} free prompts used. Choose a paid plan for new prompts.`,
    included: "Surplus generation uses your shared points.",
    approvalRequired: owner ? "Review and approve your builder seat in Billing." : "Ask an Owner or Billing member to approve your builder seat.",
    subscriptionRequired: "A paid subscription is required to generate apps.",
    paused: "Generation is paused for you in this workspace. Check your access or try again later.",
  }
  const covered = status === "trial" || status === "included"
  const review = !covered && status !== "checking"
  if (compact && !review) return covered ? whenCovered ?? null : null
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="status">
      <span>{messages[status]}{!compact && status === "included" ? " Choose Normal or High in Chat to see the current rates." : ""}</span>
      {covered || status === "promptLimit" ? whenCovered : null}
      {review && owner && status !== "unavailable" ? <Link to={to.orgPlace(org, "billing")}>Open billing</Link> : null}
      {review ? <Button size="sm" variant="outline" onClick={() => setRetry((n) => n + 1)}>Check again</Button> : null}
    </div>
  )
}
