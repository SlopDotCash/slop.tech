// spec/web/index.md, "Story: Share a project and open what is shared"; spec/hosting/index.md, "Story: Publish and go back"; spec/design/index.md, "Story: Undo, redo and restore"
import { Alert, Button, Dialog, DialogContent, DialogTitle, Label, Select, SelectOption } from "@repo/ui"
import { strToU8 } from "fflate"
import { useState } from "react"
import { type App, mayExportVersion } from "../../../gen/hosting.ts"
import { sourceOf } from "../../building.vibe"
import { GitHubSource } from "./GitHubSource.tsx"
import { Icon } from "../../Icon.tsx"
import { attempt } from "../../run.ts"
import { downloadOf } from "../../sharing.vibe"
import { type Copy, archiveFiles, jsonCopy, zipCopy } from "../../shell/copies.ts"
import { SavedCopy } from "../../shell/SavedCopy.tsx"
import type { Place } from "./acting.tsx"

export function DownloadDesign({ place, version }: { readonly place: Place; readonly version: number }) {
  const [busy, setBusy] = useState(false)
  const [copy, setCopy] = useState<Copy>()
  const download = async () => {
    setBusy(true)
    const outcome = await attempt(place.runtime, downloadOf(place.org, place.project, version))
    setBusy(false)
    if (outcome.kind === "failed") place.toast({ id: "design", title: "The design did not download. Try again.", variant: "danger" })
    else setCopy(jsonCopy(outcome.value, `design-${version}`))
  }
  return (
    <>
      <Button variant="outline" loading={busy} disabled={busy} onClick={() => void download()}><Icon name="download" />Download design and stories</Button>
      {copy === undefined ? null : <SavedCopy copy={copy} />}
    </>
  )
}

const json = (value: unknown) => strToU8(JSON.stringify(value, null, 2))

interface ExportProps {
  readonly place: Place
  readonly name: string
  readonly owner: boolean
  readonly design: number | undefined
  readonly app: App | undefined
  readonly advanced: boolean
  readonly source: boolean
  readonly onClose: () => void
}

export function ExportProject({ place, name, owner, design, app, advanced, source, onClose }: ExportProps) {
  const versions = app === undefined ? [] : [...new Set([app.live, ...app.released])].filter((version) => mayExportVersion(app, version, "Editor")).sort((a, b) => b - a)
  const [picked, setPicked] = useState<number>()
  const version = versions.find((v) => v === picked) ?? versions.find((v) => v === app?.live) ?? versions[0]
  const [copy, setCopy] = useState<Copy>()
  const [busy, setBusy] = useState<"source" | "project">()
  const [problem, setProblem] = useState<string>()
  const download = async (kind: "source" | "project") => {
    if (version === undefined || (kind === "project" && design === undefined)) return
    setBusy(kind)
    setProblem(undefined)
    try {
      const built = await attempt(place.runtime, sourceOf(place.org, place.project, version, kind))
      if (built.kind !== "ok") {
        setProblem("That version could not be downloaded just now. Try again in a moment, or pick another version.")
        return
      }
      const { source, files, commit, customerData } = built.value
      if (source === undefined && kind === "source") {
        setProblem(`Version ${version} was built before slop.tech kept its code, so it has none to download. Every version built from now on keeps it.`)
        return
      }
      const archive: Record<string, Uint8Array> = source === undefined ? {} : archiveFiles("source", source)
      const manifest = { format: "slop.tech/v1", project: place.project, name, appVersion: version, commit: commit ?? null, source: source === undefined ? "not-kept" : "source/" }
      if (kind === "project") {
        const result = await attempt(place.runtime, downloadOf(place.org, place.project, design))
        if (result.kind !== "ok") {
          setProblem("The design could not be read. Try the download again.")
          return
        }
        Object.assign(archive, archiveFiles("site", files))
        archive["design.json"] = json(result.value)
        archive["stories.json"] = json(result.value.doc.stories)
        for (const screen of result.value.screens) archive[`screens/${screen.id}.html`] = strToU8(screen.html)
        archive["manifest.json"] = json({ ...manifest, designRevision: result.value.version, customerData })
      } else {
        archive["manifest.json"] = json(manifest)
      }
      setCopy(zipCopy(`${name}-${kind}-v${version}`, archive))
    } catch {
      setProblem("The download could not be made. Try a different version.")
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
            <p className="text-sm">Design version {design}, with its screens and stories.</p>
            <DownloadDesign place={place} version={design} />
          </div>
        )}
        {version === undefined || app === undefined ? (
          <p className="text-sm text-muted-foreground">{app !== undefined && app.live > 0 ? "Every version of the app was taken down, so its code can’t be downloaded." : "Once the app is built, you can download it here too."}</p>
        ) : (
          <div className="flex flex-col gap-3 border-t border-border pt-4">
            <Label htmlFor="export-version">App version</Label>
            <Select id="export-version" value={String(version)} disabled={busy !== undefined} onValueChange={(next) => setPicked(Number(next))}>
              {versions.map((v) => <SelectOption key={v} value={String(v)}>Version {v}{v === app.live ? " · Preview" : ""}{v === app.published && app.online ? " · Live" : ""}</SelectOption>)}
            </Select>
            <p className="text-sm">{owner
              ? "The project download holds this version of the app with the current design and stories. The design may have changed since this version was built."
              : advanced ? "You can download this version's app code. Only the owner can download the whole project." : "Only the owner can download the whole project."}</p>
            <p className="text-xs text-muted-foreground">What your app's users saved, and their sign-ins, stay on slop.tech with the preview and the published app, and are not in this download: download them from See what your app keeps on the App tab. Passwords and keys for other services, and anything saved in a browser, are not in it either.</p>
            <div className="flex flex-wrap gap-2">
              {advanced ? <Button variant="outline" loading={busy === "source"} disabled={busy !== undefined} onClick={() => void download("source")}>Download app code</Button> : null}
              {owner ? <Button loading={busy === "project"} disabled={busy !== undefined || design === undefined} onClick={() => void download("project")}>Download project</Button> : null}
            </div>
          </div>
        )}
        {source ? <GitHubSource key={`${place.org}/${place.project}`} place={place} /> : null}
        {copy === undefined ? null : <SavedCopy copy={copy} />}
      </DialogContent>
    </Dialog>
  )
}
