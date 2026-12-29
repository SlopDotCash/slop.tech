// spec/checks/index.md, "Story: Check every change"; spec/hosting/index.md, "Story: Preview every change"; spec/chat/index.md, "Story: Talk to one chat per project"
import { Button, Card, cn, CodeBlock, CopyButton, Disclosure, EmptyState } from "@repo/ui"
import { type AppAccessRequest, connectionLabel, type RuleEvidenceList } from "@vc/kit"
import { useRef, useState } from "react"
import { Icon } from "../../Icon.tsx"
import { RuleList, RuleSummary } from "../prd/RuleResults.tsx"
import { PreviewFrame } from "../PreviewFrame.tsx"
import { PreviewPicker } from "../PreviewPicker.tsx"
import { type BuildStep, type PreviewPoint, type ResolvedChecks, type ResolvedPreview, viewports } from "./chatFrames.ts"

const icons = {
  done: "check",
  running: "cycle",
  failed: "x",
  pending: "pending",
} as const

export function StepIcon({ status }: { readonly status: BuildStep["status"] }) {
  return (
    <span role="img" aria-label={status} className="inline-flex shrink-0">
      <Icon name={icons[status]} className={cn(
        status === "running" && "text-foreground motion-safe:animate-spin",
        status === "done" && "text-ok",
        status === "failed" && "text-destructive",
        status === "pending" && "text-muted-foreground/60",
      )} />
    </span>
  )
}

type StepRow = Pick<BuildStep, "id" | "label"> & { readonly status: BuildStep["status"] | undefined }

export function StepList({ steps }: { readonly steps: ReadonlyArray<StepRow> }) {
  return (
    <ol className="flex flex-col gap-2.5 text-sm">
      {steps.map((step) => (
        <li key={step.id} className={cn("flex items-center gap-2", step.status !== "running" && "text-muted-foreground")}>
          {step.status ? <StepIcon status={step.status} /> : null}
          {step.label}
        </li>
      ))}
    </ol>
  )
}

const stageStatus = { ok: "done", fail: "failed", wait: "pending", run: "running", off: undefined } as const

export function ConnectionRequest({ request }: { readonly request: AppAccessRequest }) {
  const groups = Map.groupBy(request.requirements, item => item.kind)
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-sm">
        {Array.from(groups, ([kind, items]) => (
          <div key={kind} className="contents">
            <dt className="text-muted-foreground">{connectionLabel[kind]}</dt>
            <dd className="min-w-0 font-mono break-all">{items.map(item => item.name).join(", ")}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted-foreground">Share the setup request with the Slop operator. It lists the connections this version needs. Keep credentials out of Chat.</p>
      <Button asChild variant="outline" size="sm">
        <a download="request.json" href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(request, null, 2))}`}>Download setup request</a>
      </Button>
    </div>
  )
}

export function CheckResults({ checks }: { readonly checks: ResolvedChecks }) {
  if (!checks.stages.length) return null
  const count = `${checks.passed} of ${checks.total}`
  const summary = checks.result === "Passed" && checks.passed === checks.total ? `All ${checks.total} stages passed`
    : checks.result === "Cancelled" ? `Checks cancelled · ${count} passed`
    : checks.failedStage ? `${checks.failedStage} failed · ${count} passed`
    : `${count} checks passed`
  const finished = checks.result !== "Idle" && checks.result !== "Running"
  const steps = checks.stages.map(({ name, label = name, state }) => {
    const reason = state === "off" ? checks.result === "Cancelled" ? "Cancelled" : "Skipped"
      : finished && (state === "wait" || state === "run") ? "Not run" : undefined
    return { id: name, label: reason ? `${label} · ${reason}` : label, status: reason ? undefined : stageStatus[state] }
  })
  return (
    <Disclosure summary={summary}>
      <StepList steps={steps} />
      {checks.checkLog ? <CodeBlock code={checks.checkLog} language="log" showLineNumbers /> : null}
    </Disclosure>
  )
}

export function BranchRules({ stories, imported }: { readonly stories: typeof RuleEvidenceList.Type; readonly imported: boolean }) {
  const titles = Map.groupBy(stories, ({ story }) => story)
  const failing = stories.some(({ rules }) => rules.some(rule => rule.state === "failing"))
  return (
    <Disclosure summary={imported ? "Rules in this import" : "Rules in this thread"} defaultOpen={failing}>
      <div className="space-y-4">
        {stories.map(({ file, story, body, rules }) => {
          const title = titles.get(story)?.length === 1 ? story : `${story} · ${file}`
          return (
            <section key={JSON.stringify([file, story])} className="space-y-2">
              <h3 className="font-medium wrap-anywhere">{title}</h3>
              <p className="text-sm wrap-anywhere text-muted-foreground">{body}</p>
              <RuleSummary title={title} rules={rules} />
              <RuleList title={title} rules={rules} />
            </section>
          )
        })}
      </div>
    </Disclosure>
  )
}

const previewStatus = {
  Building: "Building live preview…",
  Stopped: "Build stopped.",
  Lapsed: "This preview has expired.",
  NeedsLink: "Could not load the preview link.",
  Failed: "This preview is unavailable.",
  None: "Waiting for a published preview.",
} as const

export function DesignPreview({ preview, memberLink, registration, point, onPoint, onRefresh, onRefreshChecks }: {
  readonly preview: ResolvedPreview
  readonly memberLink: string
  readonly registration: string | undefined
  readonly onRefresh: () => void
  readonly onRefreshChecks: (() => void) | undefined
  readonly point?: PreviewPoint
  readonly onPoint?: (point: PreviewPoint) => void
}) {
  const [chosenViewport, setChosenViewport] = useState<(typeof viewports)[number]>()
  const viewport = chosenViewport ?? viewports.find((size) => size.label === point?.viewport) ?? viewports[0]
  const marked = point?.viewport === viewport.label ? point : undefined
  const [marking, setMarking] = useState<string>()
  const markButtonRef = useRef<HTMLButtonElement>(null)
  const frameKey = preview.state === "Live" ? `${preview.displayUrl}/${registration}/${preview.sha}` : undefined
  const picking = frameKey !== undefined && marking === frameKey
  const cancel = () => {
    setMarking(undefined)
    markButtonRef.current?.focus({ preventScroll: true })
  }

  return (
    <Card className="flex min-h-0 min-w-0 flex-col gap-4 p-3 sm:p-4 xl:overflow-y-auto">
      {preview.state === "Live" ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted px-3 py-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <a
                href={preview.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 truncate font-mono text-xs text-foreground"
              >
                {preview.displayUrl}
              </a>
            </div>
            <CopyButton value={memberLink} label="Copy member link" title="Copy link for signed-in project members" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1" role="group" aria-label="Preview viewport">
              {viewports.map((size) => (
                <Button
                  key={size.label}
                  size="sm"
                  variant={viewport === size ? "secondary" : "ghost"}
                  aria-pressed={viewport === size}
                  onClick={() => setChosenViewport(size)}
                >
                  {size.label}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {onPoint ? (
                <Button
                  ref={markButtonRef}
                  type="button"
                  size="sm"
                  variant={picking ? "secondary" : "outline"}
                  aria-pressed={picking}
                  onClick={() => setMarking(picking ? undefined : frameKey)}
                >
                  {picking ? "Cancel" : "Mark a spot"}
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setMarking(undefined)
                  onRefresh()
                }}
              >
                Refresh
              </Button>
              <Button asChild size="sm" variant="outline">
                <a href={preview.url} target="_blank" rel="noopener noreferrer">Open preview</a>
              </Button>
            </div>
          </div>

          <div className="min-w-0 overflow-x-auto rounded-lg border border-border bg-muted p-1">
            <div
              className={cn("relative isolate mx-auto", !marked && viewport.width)}
              style={marked ? { width: marked.width, height: marked.height } : undefined}
            >
              <PreviewFrame
                title="Live preview"
                url={preview.url}
                className={cn(
                  "block rounded-md border-0 bg-background",
                  marked ? "h-full w-full" : ["h-[62dvh]", viewport.width],
                  viewport.label !== "Desktop" && "shadow-sm",
                )}
              />
              {picking && onPoint ? (
                <PreviewPicker label="Place a mark on the preview" onCancel={cancel} onPick={(position) => {
                  if (position.width <= 0 || position.height <= 0) return
                  onPoint({ ...position, viewport: viewport.label })
                  cancel()
                }} />
              ) : null}
              {marked ? (
                <span
                  role="img"
                  aria-label="Marked spot"
                  style={{ left: `${marked.x}%`, top: `${marked.y}%` }}
                  className="pointer-events-none absolute size-4 -translate-1/2 rounded-full border-2 border-background bg-info shadow-md ring-2 ring-info"
                />
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <EmptyState title={onRefreshChecks ? "Check results unavailable" : previewStatus[preview.state]}>
          {onRefreshChecks ? (
            <Button type="button" size="sm" variant="outline" onClick={onRefreshChecks}>Refresh check results</Button>
          ) : preview.state === "NeedsLink" ? (
            <Button type="button" size="sm" variant="outline" onClick={onRefresh}>Refresh access</Button>
          ) : null}
          {preview.previous ? (
            <Button asChild size="sm" variant="outline">
              <a href={preview.previous.url} target="_blank" rel="noopener noreferrer">
                Previous preview
              </a>
            </Button>
          ) : null}
        </EmptyState>
      )}
    </Card>
  )
}
