// spec/chat/index.md, "Story: Attach files to a prompt or message"; spec/projects/index.md, "Story: Start a project from a prompt"
import { type ChangeEvent, type ClipboardEvent, type DragEvent, useRef, useState } from "react"
import { draftOwner, type HomeDraft, readBrowserFiles, releaseDraftFiles, saveHomeDraft } from "../../attachments.ts"
import { storageWarning, storeFiles } from "../../drafts.vibe"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../shell/watches.ts"

export function useProjectDraft(runtime: AppRuntime, initial: HomeDraft, submitting: boolean) {
  const [edited, setEdited] = useState<HomeDraft>()
  const draft = edited ?? initial
  const [error, setError] = useState<string>()
  const [dragging, setDragging] = useState(false)
  const [reading, setReading] = useState(false)
  const busy = submitting || reading
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const update = (next: HomeDraft) => {
    setEdited(next)
    setError(saveHomeDraft(next) ? undefined : "This browser could not save your draft. Keep this tab open.")
  }
  const updateTier = (tier: NonNullable<HomeDraft["tier"]>) => update({ ...draft, person: initial.person, tier })
  const updatePrompt = (prompt: string) => update({ ...draft, person: initial.person, prompt })
  const removeAttachment = (id: string) => {
    if (!busy) update({ ...draft, person: initial.person, attachments: draft.attachments.filter((file) => file.id !== id) })
  }
  const addFiles = async (files: ReadonlyArray<File>) => {
    if (!files.length || busy) return
    setReading(true)
    const result = await readBrowserFiles(files, draft.attachments)
    if (!result.ok) {
      setReading(false)
      setError(result.message)
      return
    }
    const saved = await attempt(runtime, storeFiles(result.attachments))
    setReading(false)
    if (!fieldRef.current) {
      releaseDraftFiles(result.attachments)
      return
    }
    update({ ...draft, person: draftOwner(), prompt: fieldRef.current.value, attachments: [...draft.attachments, ...result.attachments] })
    if (saved.kind === "failed") setError(storageWarning)
  }
  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.currentTarget.files ?? [])]
    event.currentTarget.value = ""
    void addFiles(files)
  }
  const handleDrop = (event: DragEvent<HTMLFormElement>) => {
    event.preventDefault()
    setDragging(false)
    void addFiles([...event.dataTransfer.files])
  }
  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!event.clipboardData.files.length) return
    if (!event.clipboardData.getData("text/plain")) event.preventDefault()
    void addFiles([...event.clipboardData.files])
  }
  return { ...draft, error, setError, busy, dragging, setDragging, fieldRef, fileInputRef, updatePrompt, updateTier, removeAttachment, handleFileChange, handleDrop, handlePaste }
}
