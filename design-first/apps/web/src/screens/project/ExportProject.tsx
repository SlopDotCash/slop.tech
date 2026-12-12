// spec/web/index.md, "Story: Share a project and open what is shared"; spec/hosting/index.md, "Story: Publish and go back"; spec/design/index.md, "Story: Undo, redo and restore"
import { Alert, Button, Dialog, DialogContent, DialogTitle, Label, Select, SelectOption } from "@repo/ui"
import type { AppFile } from "@vc/kit"
import { strToU8, zipSync } from "fflate"
import { useState } from "react"
import { type App, mayExportVersion } from "../../../gen/hosting.ts"
import { sourceOf } from "../../building.vibe"
import { GitHubSource } from "./GitHubSource.tsx"
import { Icon } from "../../Icon.tsx"
import { attempt } from "../../run.ts"
import { downloadOf } from "../../sharing.vibe"
import { SaveBlob, SavedCopy } from "../../shell/SavedCopy.tsx"
import type { Place } from "./acting.tsx"

export function DownloadDesign({ place, version }: { readonly place: Place; readonly version: number }) {
  const [busy, setBusy] = useState(false)
  const [copy, setCopy] = useState<{ readonly value: unknown }>()
  const download = async () => {
    setBusy(true)
    const outcome = await attempt(place.runtime, downloadOf(place.org, place.project, version))
    setBusy(false)
    if (outcome.kind === "failed") place.toast({ id: "design", title: "The design did not download. Try again.", variant: "danger" })
    else setCopy({ value: outcome.value })
  }
  return (
    <>
      <Button variant="outline" loading={busy} disabled={busy} onClick={() => void download()}><Icon name="download" />Download design and stories</Button>
      {copy === undefined ? null : <SavedCopy copy={copy} name={`design-${version}`} />}
    </>
  )
}

const entries = (folder: string, files: ReadonlyArray<AppFile>) => files.map(({ path, base64 }) => {
  if (/[\\:\p{Cc}]/u.test(path) || path.split("/").some((part) => part === "" || part === "." || part === "..")) throw new Error("Invalid archive path")
  return [`${folder}/${path}`, Uint8Array.from(atob(base64), (byte) => byte.charCodeAt(0))] as const
})

const json = (value: unknown) => strToU8(JSON.stringify(value, null, 2))

interface ExportProps {
  readonly place: Place
  readonly name: string
  readonly owner: boolean
  readonly design: number | undefined
  readonly app: App | undefined
  readonly onClose: () => void
}

export function ExportProject({ place, name, owner, design, app, onClose }: ExportProps) {
  const versions = app === undefined ? [] : [...new Set([app.live, ...app.released])].filter((version) => mayExportVersion(app, version, "Editor")).sort((a, b) => b - a)
  const [picked, setPicked] = useState<number>()
  const version = versions.find((v) => v === picked) ?? versions[0]
  const [copy, setCopy] = useState<{ readonly name: string; readonly archive: Blob }>()
  const [busy, setBusy] = useState<"source" | "project">()
  const [problem, setProblem] = useState<string>()
  const download = async (kind: "source" | "project") => {
    if (version === undefined || (kind === "project" && design === undefined)) return
    setBusy(kind)
    setProblem(undefined)
    try {
      const built = await attempt(place.runtime, sourceOf(place.org, place.project, version, kind))
      if (built.kind !== "ok" || built.value.source === undefined || built.value.commit === undefined) {
        setProblem("Source unavailable for that version. Check your access or build a new preview.")
        return
      }
      const { source, files, commit, customerData } = built.value
      const archive = Object.fromEntries(entries("source", source))
      const manifest = { format: "slop.tech/v1", project: place.project, name, appVersion: version, commit }
      if (kind === "project") {
        const result = await attempt(place.runtime, downloadOf(place.org, place.project, design))
        if (result.kind !== "ok") {
          setProblem("The design could not be read. Try the download again.")
          return
        }
        Object.assign(archive, Object.fromEntries(entries("site", files)))
        archive["design.json"] = json(result.value)
        archive["stories.json"] = json(result.value.doc.stories)
        for (const screen of result.value.screens) archive[`screens/${screen.id}.html`] = strToU8(screen.html)
        archive["manifest.json"] = json({ ...manifest, designRevision: result.value.version, customerData })
      } else {
        archive["manifest.json"] = json(manifest)
      }
      setCopy({ name: `${name}-${kind}-v${version}`, archive: new Blob([new Uint8Array(zipSync(archive, { level: 0 }))], { type: "application/zip" }) })
    } catch {
      setProblem("The archive could not be created. Try a different version.")
    } finally {
      setBusy(undefined)
    }
  }
  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose() }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogTitle>Export project</DialogTitle>
        {problem === undefined ? null : <Alert variant="destructive">{problem}</Alert>}
        {design === undefined ? null : (
          <div className="flex flex-col items-start gap-2">
            <p className="text-sm">Design version {design} includes screens and stories in one JSON file.</p>
            <DownloadDesign place={place} version={design} />
          </div>
        )}
        {version === undefined || app === undefined ? (
          <p className="text-sm text-muted-foreground">When a checked app is available, you can also download its source.</p>
        ) : (
          <div className="flex flex-col gap-3 border-t border-border pt-4">
            <Label htmlFor="export-version">App version</Label>
            <Select id="export-version" value={String(version)} disabled={busy !== undefined} onValueChange={(next) => setPicked(Number(next))}>
              {versions.map((v) => <SelectOption key={v} value={String(v)}>Version {v}{v === app.live ? " · Preview" : ""}{v === app.published && app.online ? " · Live" : ""}</SelectOption>)}
            </Select>
            {owner ? (
              <p className="text-sm">The project ZIP combines this app’s source and website with the current design and stories. The design may have changed since the build.</p>
            ) : <p className="text-sm">You can download the source. Only the owner can export the full project.</p>}
            <p className="text-xs text-muted-foreground">This static site has no hosted customer database. Downloads exclude platform credentials, environment files and any data held by external services or browsers.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" loading={busy === "source"} disabled={busy !== undefined} onClick={() => void download("source")}>Download source ZIP</Button>
              {owner ? <Button loading={busy === "project"} disabled={busy !== undefined || design === undefined} onClick={() => void download("project")}>Download project ZIP</Button> : null}
            </div>
          </div>
        )}
        {owner ? <GitHubSource key={`${place.org}/${place.project}`} place={place} /> : null}
        {copy === undefined ? null : <SaveBlob file={copy.archive} name={`${copy.name}.zip`} />}
      </DialogContent>
    </Dialog>
  )
}
