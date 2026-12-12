// spec/web/index.md, "Story: Write the stories and link them to the design"; spec/design/index.md, "Story: Undo, redo and restore"; spec/design/index.md, "A restore is a new version holding an earlier version's document, so it loses nothing and Undo takes it back"
import { Button, EmptyState, Skeleton } from "@repo/ui"
import { Stream } from "effect"
import { useState } from "react"
import { historyOf, restore, type HistoryEntry, versionOf } from "../../design.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { useLive } from "../../live.ts"
import { to } from "../../routes.ts"
import { LoadFailed } from "../../shell/Notices.tsx"
import { DownloadDesign } from "./ExportProject.tsx"
import { acted, type Place } from "./acting.tsx"
import { capital, historySaid, whenSaid } from "./words.ts"

interface HistoryProps {
  readonly place: Place
  readonly viewer: string
  readonly canEdit: boolean
}

export function HistoryPane({ place, viewer, canEdit }: HistoryProps) {
  const { runtime, org, project } = place
  const history = useLive(runtime, `history/${org}/${project}`, () => historyOf(org, project))
  const [picked, setPicked] = useState<number | undefined>(undefined)
  const entries = history.kind === "value" ? history.value : []
  const chosen = entries.find((entry) => entry.version === picked) ?? entries.find((entry) => entry.shown) ?? entries[0]
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3 md:p-6">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight">Version history</h2>
          <Link to={to.tab(project, "design")} className="rounded-md px-3 py-1.5 text-sm font-medium no-underline hover:bg-muted">Done</Link>
        </div>
        {history.kind === "failed" ? <LoadFailed why={history.error} retry={history.retry} subject="Version history" /> : null}
        {history.kind === "waiting" ? <Skeleton className="h-64 rounded-xl" /> : null}
        {chosen === undefined ? null : (
          <Look
            key={chosen.version}
            place={place}
            entry={chosen}
            expected={entries.find((entry) => entry.shown)?.version ?? -1}
            versions={entries.length}
            viewer={viewer}
            canEdit={canEdit}
            onRestored={() => setPicked(undefined)}
          />
        )}
        <ol aria-label="Versions, newest first" className="flex flex-col gap-0.5">
          {entries.map((entry) => (
            <li key={entry.version}>
              <button
                type="button"
                aria-pressed={entry.version === chosen?.version}
                onClick={() => setPicked(entry.version)}
                className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-muted aria-pressed:bg-muted"
              >
                <Icon name={entry.why === "Restored" ? "restore" : entry.why === "StoryEdited" ? "story" : entry.why === "Sent" ? "chat" : "history"} className="text-muted-foreground" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{historySaid(entry, viewer)}</span>
                  <span className="text-xs text-muted-foreground">{whenSaid(entry.at)}</span>
                </span>
                {entry.shown ? <><span aria-hidden className="size-2 shrink-0 rounded-full bg-ok" /><span className="sr-only">, showing now</span></> : null}
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}

interface LookProps {
  readonly place: Place
  readonly entry: HistoryEntry
  readonly expected: number
  readonly versions: number
  readonly viewer: string
  readonly canEdit: boolean
  readonly onRestored: () => void
}

function Look({ place, entry, expected, versions, viewer, canEdit, onRestored }: LookProps) {
  const { runtime, org, project } = place
  const [screen, setScreen] = useState<number | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const version = useLive(runtime, `version/${org}/${project}/${entry.version}/${screen ?? "first"}`, () => Stream.fromEffect(versionOf(org, project, entry.version, screen)))
  const look = version.kind === "value" ? version.value : undefined
  const bringBack = async () => {
    setBusy(true)
    const done = await acted(place, restore(org, project, entry.version, expected, versions), (after) => capital(after.view.undo?.note ?? "Restored the version"))
    setBusy(false)
    if (done !== undefined) onRestored()
  }
  return (
    <section aria-label="The version picked" className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex min-w-0 flex-1 flex-col">
          <strong className="font-medium">{historySaid(entry, viewer)}</strong>
          <span className="text-xs text-muted-foreground">{whenSaid(entry.at)}</span>
        </p>
        {canEdit ? <DownloadDesign place={place} version={entry.version} /> : null}
        {entry.shown ? (
          <span className="flex items-center gap-2 text-sm text-muted-foreground"><span aria-hidden className="size-2 rounded-full bg-ok" />Showing now</span>
        ) : !canEdit ? null : (
          <Button loading={busy} disabled={busy} onClick={() => void bringBack()}><Icon name="restore" />Restore this version</Button>
        )}
      </div>
      {version.kind === "failed" ? <LoadFailed why={version.error} retry={version.retry} subject="This version" /> : null}
      {look === undefined ? (version.kind === "waiting" ? <Skeleton className="h-48 rounded-lg" /> : null) : look.screen === undefined ? (
        <EmptyState title="Nothing in the design yet" />
      ) : (
        <>
          <span aria-hidden className="relative block h-56 overflow-hidden rounded-lg border border-border bg-background">
            <iframe tabIndex={-1} title="" sandbox="" srcDoc={look.screen.html} className="pointer-events-none absolute top-0 left-0 h-[200%] w-[200%] origin-top-left scale-50" />
          </span>
          <div role="group" aria-label="Screens in this version" className="flex flex-wrap gap-1">
            {look.doc.screens.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={s.id === look.screen?.id}
                onClick={() => setScreen(s.id)}
                className="rounded-md border border-border px-2.5 py-1 text-xs aria-pressed:border-ring aria-pressed:bg-muted"
              >
                {s.name}
              </button>
            ))}
          </div>
        </>
      )}
      {look === undefined || look.doc.stories.length === 0 ? null : (
        <ul aria-label="Stories in this version" className="flex flex-col gap-1 text-sm text-muted-foreground">
          {look.doc.stories.map((s) => (
            <li key={s.id}>
              <details>
                <summary className="cursor-pointer">{`${s.title} · ${s.steps.length} ${s.steps.length === 1 ? "step" : "steps"}`}</summary>
                <p className="mt-1 text-foreground">{s.purpose}</p>
                <ol className="list-decimal pl-5">{s.steps.map((step) => <li key={step.id}>{step.text}</li>)}</ol>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
