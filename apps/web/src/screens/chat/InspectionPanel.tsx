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
  Input,
  Progress,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@repo/ui"
import { useRef, useState } from "react"
import { PreviewFrame } from "../PreviewFrame.tsx"
import { PreviewPicker, type PreviewPosition } from "../PreviewPicker.tsx"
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

const previewStatus = {
  Building: "Building live preview…",
  Stopped: "Build stopped.",
  Lapsed: "This preview has expired.",
  Failed: "This preview is unavailable.",
  None: "Waiting for a published preview.",
} as const

interface InspectionPanelProps {
  readonly tab: InspectionTab
  readonly onTabChange: (tab: InspectionTab) => void
  readonly diffFiles: ReadonlyArray<DiffFile>
  readonly checks: ResolvedChecks
  readonly preview: ResolvedPreview
  readonly previewVersion?: string
  readonly isWorking: boolean
  readonly design?: boolean
  readonly point?: PreviewPoint
  readonly onPoint?: (point: PreviewPoint) => void
}

const viewports = [
  { label: "Desktop", width: "w-full" },
  { label: "Tablet", width: "w-3xl max-w-none" },
  { label: "Mobile", width: "w-[375px] max-w-full" },
] as const

export type PreviewPoint = PreviewPosition & { readonly viewport: (typeof viewports)[number]["label"] }

export const previewLocation = ({ x, y, width, height, viewport }: PreviewPoint) =>
  `${viewport} preview (${width} × ${height}) · ${x}% from the left, ${y}% from the top`

function ChangedFiles({ files }: { readonly files: ReadonlyArray<DiffFile> }) {
  const [search, setSearch] = useState("")
  const query = search.trim().toLowerCase()
  const matches = query
    ? files.filter((file) => file.path.toLowerCase().includes(query) || file.patch.toLowerCase().includes(query))
    : files
  const additions = matches.reduce((sum, file) => sum + file.additions, 0)
  const deletions = matches.reduce((sum, file) => sum + file.deletions, 0)

  return (
    <>
      <Input
        type="search"
        aria-label="Search changed files"
        placeholder="Search paths or changes"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground" role="status">
        <span>{query ? `${matches.length} of ` : ""}{files.length} {files.length === 1 ? "file" : "files"} changed</span>
        <span className="flex items-center gap-2 font-mono tabular-nums">
          <span className="text-ok">+{additions}</span>
          <span className="text-destructive">-{deletions}</span>
        </span>
      </div>
      {matches.length === 0 ? <EmptyState title="No matching changes" /> : null}
      {matches.map((file, index) => {
        const diff = <DiffView key={file.path} filename={file.path} diff={file.patch} showLineNumbers />
        if (matches.length <= 4) return diff
        return (
          <Disclosure
            key={file.path}
            defaultOpen={index < 2}
            summary={
              <span className="flex min-w-0 items-center gap-2 font-mono text-xs">
                <span className="truncate text-foreground">{file.path}</span>
                <span className="text-ok">+{file.additions}</span>
                <span className="text-destructive">-{file.deletions}</span>
              </span>
            }
          >
            {diff}
          </Disclosure>
        )
      })}
    </>
  )
}

export function InspectionPanel({
  tab,
  onTabChange,
  diffFiles,
  checks,
  preview,
  previewVersion,
  isWorking,
  design,
  point,
  onPoint,
}: InspectionPanelProps) {
  const [chosenViewport, setViewport] = useState<(typeof viewports)[number]>()
  const viewport = chosenViewport ?? viewports.find((size) => size.label === point?.viewport) ?? viewports[0]
  const marked = point?.viewport === viewport.label ? point : undefined
  const [reloadTick, setReloadTick] = useState(0)
  const [marking, setMarking] = useState<string>()
  const markButton = useRef<HTMLButtonElement>(null)
  const frameKey = preview.state === "Live" ? `${preview.url}#${previewVersion ?? ""}#${reloadTick}` : undefined
  const picking = frameKey !== undefined && marking === frameKey
  const cancel = () => {
    setMarking(undefined)
    markButton.current?.focus({ preventScroll: true })
  }

  return (
    <Card className="flex min-w-0 flex-col gap-4 p-3 sm:p-4">
      <Tabs value={tab} onValueChange={(next) => { setMarking(undefined); onTabChange(next as InspectionTab) }} variant="segmented">
        <TabsList aria-label="Inspect thread">
          <TabsTrigger value="changes">Changes</TabsTrigger>
          <TabsTrigger value="checks">Checks</TabsTrigger>
          <TabsTrigger value="preview">Preview</TabsTrigger>
        </TabsList>

        <TabsContent value="changes" className="flex flex-col gap-3 pt-2">
          {diffFiles.length > 0 ? (
            <ChangedFiles files={diffFiles} />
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
          {preview.state === "Live" ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted px-3 py-2">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <Badge variant="success" dot>{preview.state}</Badge>
                  <a
                    href={preview.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 truncate font-mono text-xs text-foreground"
                  >
                    {preview.displayUrl}
                  </a>
                </div>
                <CopyButton value={preview.url} label="Copy preview URL" />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1" role="group" aria-label="Preview viewport">
                  {viewports.map((size) => (
                    <Button
                      key={size.label}
                      size="sm"
                      variant={viewport === size ? "secondary" : "ghost"}
                      aria-pressed={viewport === size}
                      onClick={() => setViewport(size)}
                    >
                      {size.label}
                    </Button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {onPoint ? (
                    <Button
                      ref={markButton}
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
                    onClick={() => setReloadTick((prev) => prev + 1)}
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
                    key={frameKey}
                    title="Live preview"
                    url={preview.url}
                    className={cn(
                      "block rounded-md border-0 bg-background",
                      marked ? "h-full w-full" : [design ? "h-[62dvh]" : "h-96", viewport.width],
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
            <EmptyState title={previewStatus[preview.state]}>
              {preview.previous ? (
                <Button asChild size="sm" variant="outline">
                  <a href={preview.previous.url} target="_blank" rel="noopener noreferrer">
                    Previous preview <span className="font-mono text-xs">{preview.previous.sha.slice(0, 8)}</span>
                  </a>
                </Button>
              ) : null}
            </EmptyState>
          )}
        </TabsContent>
      </Tabs>
    </Card>
  )
}
