// spec/web/index.md, "Story: Choose a plan and know what is left"; spec/billing/index.md, "Story: Choose a plan"
import { Button, type ToastInput, useToast } from "@repo/ui"
import { createElement, useState } from "react"
import { retryStripe, StripeBlocked } from "../../account.vibe"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../runtime.vibe"
import { Refused } from "../../transport.vibe"

type Retrying = (busy: boolean) => void

function RetryStripe({ runtime, blocked, retrying }: { readonly runtime: AppRuntime; readonly blocked: StripeBlocked; readonly retrying: Retrying | undefined }) {
  const [busy, setBusy] = useState(false)
  const { toast, dismiss } = useToast()
  const retry = async () => {
    setBusy(true)
    retrying?.(true)
    const outcome = await attempt(runtime, retryStripe(blocked.person, blocked.key))
    setBusy(false)
    retrying?.(false)
    if (outcome.kind === "ok") dismiss("stripe")
    else toast(stripeProblem(runtime, outcome.error, blocked.reason, retrying))
  }
  return createElement(Button, { size: "sm", variant: "outline", disabled: busy, loading: busy, onClick: () => void retry() }, "Retry Stripe")
}

export function stripeProblem(runtime: AppRuntime, error: unknown, fallback: string, retrying?: Retrying): ToastInput {
  const blocked = error instanceof StripeBlocked
  return {
    id: "stripe", local: true, variant: "danger",
    title: blocked || error instanceof Refused ? error.reason : fallback,
    action: blocked ? createElement(RetryStripe, { runtime, blocked: error, retrying }) : null,
  }
}
