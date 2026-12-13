// spec/handoff/index.md, "Only the paired computer can offer edits for its owner to review"
import { Button } from "@repo/ui"
import type { Checkpoint } from "@vc/kit"

export function CheckpointFiles({ branch, revision, edits, saving, apply }: {
  readonly branch: string
  readonly revision: string
  readonly edits: Pick<Checkpoint, "note" | "files">
  readonly saving: boolean
  readonly apply: () => void
}) {
  return (
    <div className="flex min-w-0 flex-col gap-3 text-sm">
      <p className="wrap-anywhere"><bdi>{edits.note}</bdi></p>
      <code className="text-xs wrap-anywhere">{branch}<br />{revision}</code>
      <div role="region" aria-label="Proposed file contents" tabIndex={0}
        className="max-h-64 divide-y divide-border overflow-auto overscroll-contain rounded-lg border border-border">
        {edits.files.map((file) => (
          <div key={file.path}>
            <div className="bg-muted px-3 py-2 font-mono text-xs wrap-anywhere">{file.path}</div>
            <pre dir="ltr" className="p-3 text-xs wrap-anywhere whitespace-pre-wrap">{file.content}</pre>
          </div>
        ))}
      </div>
      <p>Applying replaces these files on the thread and runs checks. This can use infrastructure credits.</p>
      <Button type="button" disabled={saving} onClick={apply}>Apply and check</Button>
    </div>
  )
}
