// spec/chat/index.md, "Story: Decide what waits on me"; spec/chat/index.md, "Approving a plan builds the reviewed wording in one answer"
import { Alert, Button, Dialog, DialogContent, DialogTitle, DialogTrigger } from "@repo/ui"
import { ApiChecks } from "@vc/kit"
import { Schema } from "effect"
import { useState } from "react"
import { BackendOutcomes } from "./BackendOutcomes.tsx"
import { planReady, type Thread } from "./chat/chatFrames.ts"

export interface ReviewedPlan {
  readonly thread: string
  readonly expectedPlan: string
  readonly expectedChecks?: typeof ApiChecks.Type
}

const sameChecks = Schema.toEquivalence(Schema.UndefinedOr(ApiChecks))

export function PlanApproval({ active, disabled, onApprove }: {
  readonly active: Thread
  readonly disabled: boolean
  readonly onApprove: (reviewed: ReviewedPlan) => void
}) {
  const [review, setReview] = useState<ReviewedPlan>()
  const { requirements, apiChecks } = active.buildState ?? {}
  if (!requirements || !planReady(active)) return null
  const changed = review && (review.thread !== active.id || review.expectedPlan !== requirements ||
    !sameChecks(review.expectedChecks, apiChecks))
  return (
    <Dialog open={!!review} onOpenChange={(open) => setReview(open
      ? { thread: active.id, expectedPlan: requirements, expectedChecks: apiChecks }
      : undefined)}>
      <DialogTrigger asChild>
        <Button data-story='spec/chat/index.md, "Story: Decide what waits on me"' size="sm" disabled={disabled}>Review full plan</Button>
      </DialogTrigger>
      {review ? (
        <DialogContent className="max-w-2xl">
          <DialogTitle>Review the full plan</DialogTitle>
          <div role="region" aria-label="Proposed requirements" tabIndex={0}
            className="min-h-0 overflow-y-auto overscroll-contain text-sm leading-relaxed wrap-anywhere">
            <p className="whitespace-pre-wrap">{review.expectedPlan}</p>
            {review.expectedChecks?.length ? (
              <>
                <h3 className="mt-4 mb-2 font-medium">Expected backend checks</h3>
                <BackendOutcomes checks={review.expectedChecks} detail unlinked />
              </>
            ) : null}
          </div>
          {changed ? <Alert variant="warn">The plan changed. Close this review and reopen the latest plan before building.</Alert> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => setReview(undefined)}>Cancel</Button>
            <Button data-story='spec/chat/index.md, "Story: Decide what waits on me"' data-quint="answer" disabled={disabled || changed} onClick={() => {
              if (disabled || changed) return
              setReview(undefined)
              onApprove(review)
            }}>Approve plan &amp; build</Button>
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  )
}
