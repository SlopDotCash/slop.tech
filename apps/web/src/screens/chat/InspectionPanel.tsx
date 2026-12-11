// spec/checks/index.md, "Story: Check every change"; spec/hosting/index.md, "Story: Preview every change"; spec/chat/index.md, "Story: Talk to one chat per project"
import {
  Badge,
  Button,
  Card,
  cn,
  CodeBlock,
  CopyButton,
  DiffView,
  Disclosure,
  EmptyState,
  Progress,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@repo/ui"
import { useState } from "react"
import type { DiffFile, ResolvedChecks, ResolvedPreview } from "./chatFrames.ts"

export type InspectionTab = "changes" | "checks" | "preview"

const stageBadgeVariant = (state: "ok" | "run" | "fail" | "wait" | "off") => {
  switch (state) {
    case "ok": return "success" as const
    case "run": return "info" as const
    case "fail": return "danger" as const
    case "wait": return "warning" as const
    case "off": return "neutral" as const
  }
}

const previewBadgeVariant = (state: ResolvedPreview["state"]) => {
  switch (state) {
    case "Live": return "success" as const
    case "Building": return "info" as const
    case "Lapsed": return "warning" as const
    case "Failed": return "danger" as const
    case "None": return "neutral" as const
  }
}

interface InspectionPanelProps {
  readonly tab: InspectionTab
  readonly onTabChange: (tab: InspectionTab) => void
  readonly diffFiles: ReadonlyArray<DiffFile>
  readonly checks: ResolvedChecks
  readonly preview: ResolvedPreview
  readonly previewVersion?: string
  readonly isWorking: boolean
}

export function InspectionPanel({
  tab,
  onTabChange,
  diffFiles,
  checks,
  preview,
  previewVersion,
  isWorking,
}: InspectionPanelProps) {
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop")
  const [reloadTick, setReloadTick] = useState(0)

  const totalAdditions = diffFiles.reduce((sum, file) => sum + file.additions, 0)
  const totalDeletions = diffFiles.reduce((sum, file) => sum + file.deletions, 0)

  return (
    <Card className="flex flex-col gap-4 p-4">
      <Tabs value={tab} onValueChange={(next) => onTabChange(next as InspectionTab)} variant="segmented">
        <TabsList aria-label="Inspect thread">
          <TabsTrigger value="changes">Changes</TabsTrigger>
          <TabsTrigger value="checks">Checks</TabsTrigger>
          <TabsTrigger value="preview">Preview</TabsTrigger>
        </TabsList>

        <TabsContent value="changes" className="flex flex-col gap-3 pt-2">
          {diffFiles.length > 0 ? (
            <>
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>{diffFiles.length} {diffFiles.length === 1 ? "file" : "files"} changed</span>
                <span className="flex items-center gap-2 font-mono tabular-nums">
                  <span className="text-ok">+{totalAdditions}</span>
                  <span className="text-destructive">-{totalDeletions}</span>
                </span>
              </div>
              <div className="flex flex-col gap-3">
                {diffFiles.length <= 4 ? (
                  diffFiles.map((file) => (
                    <DiffView key={file.path} filename={file.path} diff={file.patch} showLineNumbers />
                  ))
                ) : (
                  diffFiles.map((file, idx) => (
                    <Disclosure
                      key={file.path}
                      defaultOpen={idx < 2}
                      summary={
                        <span className="flex items-center gap-2 font-mono text-xs">
                          <span className="truncate text-foreground">{file.path}</span>
                          <span className="text-ok">+{file.additions}</span>
                          <span className="text-destructive">-{file.deletions}</span>
                        </span>
                      }
                    >
                      <DiffView filename={file.path} diff={file.patch} showLineNumbers />
                    </Disclosure>
                  ))
                )}
              </div>
            </>
          ) : (
            <EmptyState title={isWorking ? "Generating file changes…" : "No file changes yet"} />
          )}
        </TabsContent>

        <TabsContent value="checks" className="flex flex-col gap-3 pt-2">
          {checks.stages.length === 0 ? (
            <EmptyState title={isWorking ? "Checks will run once code is ready" : "No checks have run on this thread yet"} />
          ) : (
            <>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-foreground">
                    {checks.result === "Passed"
                      ? `All ${checks.total} stages passed`
                      : checks.result === "Failed" && checks.failedStage
                        ? `Failed at ${checks.failedStage}`
                        : checks.activeStage
                          ? `Running ${checks.activeStage}…`
                          : `${checks.passed} of ${checks.total} passed`}
                  </span>
                  <span className="text-muted-foreground tabular-nums">{checks.passed}/{checks.total}</span>
                </div>
                <Progress value={checks.passed} max={Math.max(1, checks.total)} aria-label="Check stages progress" />
              </div>
              <div className="flex flex-col gap-2">
                {checks.stages.map((stage) => (
                  <div
                    key={stage.name}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm",
                      stage.state === "fail" && "border-destructive/50 bg-destructive/5",
                      stage.state === "run" && "border-info/50 bg-info/5",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {stage.state === "run" ? <Spinner size="sm" aria-hidden className="text-info" /> : null}
                      <span className="truncate font-medium">{stage.label ?? stage.name}</span>
                      {stage.cached ? <Badge variant="neutral">cached</Badge> : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {stage.secs !== undefined ? <span className="text-xs text-muted-foreground tabular-nums">{stage.secs}s</span> : null}
                      <Badge variant={stageBadgeVariant(stage.state)} dot>{stage.state}</Badge>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          {checks.checkLog ? <CodeBlock code={checks.checkLog} language="log" showLineNumbers /> : null}
        </TabsContent>

        <TabsContent value="preview" className="flex flex-col gap-3 pt-2">
          {preview.url ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted px-3 py-2">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <Badge variant={previewBadgeVariant(preview.state)} dot>{preview.state}</Badge>
                  <a
                    href={preview.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 truncate font-mono text-xs text-foreground"
                  >
                    {preview.displayUrl ?? preview.url}
                  </a>
                </div>
                <CopyButton value={preview.url} label="Copy preview URL" />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1" role="group" aria-label="Preview viewport">
                  <Button
                    type="button"
                    size="sm"
                    variant={viewport === "desktop" ? "secondary" : "ghost"}
                    aria-pressed={viewport === "desktop"}
                    onClick={() => setViewport("desktop")}
                  >
                    Desktop
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={viewport === "mobile" ? "secondary" : "ghost"}
                    aria-pressed={viewport === "mobile"}
                    onClick={() => setViewport("mobile")}
                  >
                    Mobile
                  </Button>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setReloadTick((prev) => prev + 1)}
                  >
                    Refresh
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <a href={preview.url} target="_blank" rel="noopener noreferrer">Open preview</a>
                  </Button>
                </div>
              </div>

              <div className="overflow-hidden rounded-lg border border-border bg-muted p-1">
                <iframe
                  key={`${preview.url}#${previewVersion ?? ""}#${reloadTick}`}
                  title="Live preview"
                  src={preview.url}
                  sandbox="allow-scripts allow-forms allow-popups"
                  className={cn(
                    "block h-96 rounded-md border-0 bg-background transition-all",
                    viewport === "mobile" ? "mx-auto w-[375px] max-w-full shadow-sm" : "w-full",
                  )}
                />
              </div>
            </div>
          ) : (
            <EmptyState
              title={preview.state === "Building" || isWorking ? "Building live preview…" : "Preview appears after checks pass"}
            />
          )}
        </TabsContent>
      </Tabs>
    </Card>
  )
}
