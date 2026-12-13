// spec/chat/index.md, "Story: Attach files to a prompt or message"; spec/projects/index.md, "Story: Start a project from a prompt"
import { type ChangeEvent, type ClipboardEvent, type DragEvent, useRef, useState, useSyncExternalStore } from "react"
import { type HomeDraft, homeDraftUnsaved, loadHomeDraft, readBrowserFiles, releaseDraftFiles, reserveHomeDraftEdit, resolveHomeDraft, saveHomeDraft, subscribeHomeDraft, validateAttachmentBatch } from "../../attachments.ts"
import { storageWarning, storeFiles } from "../../drafts.vibe"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../shell/watches.ts"

export function useHomeDraft(person?: string): HomeDraft {
  const current = useSyncExternalStore(subscribeHomeDraft, loadHomeDraft, loadHomeDraft)
  return current.person && current.person !== person ? { person, prompt: "", attachments: [] } : { ...current, person }
}

export function useProjectDraft(runtime: AppRuntime, person: string | undefined, submitting: boolean) {
  const draft = useHomeDraft(person)
  const [problem, setProblem] = useState<string>()
  const error = problem ?? (homeDraftUnsaved() ? "This browser could not save your draft. Keep this tab open." : undefined)
  const [dragging, setDragging] = useState(false)
  const [reading, setReading] = useState(false)
  const busy = submitting || reading
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const update = (next: HomeDraft) => {
    saveHomeDraft(next)
    setProblem(undefined)
  }
  const updateTier = (tier: NonNullable<HomeDraft["tier"]>) => update({ ...draft, tier })
  const updatePrompt = (prompt: string) => update({ ...draft, prompt })
  const chooseDraft = (choice: "restore" | "keep") => {
    if (busy || !draft.person) return
    resolveHomeDraft(draft.person, choice)
    setProblem(undefined)
    fieldRef.current?.focus()
  }
  const removeAttachment = (id: string) => {
    if (!busy) update({ ...draft, attachments: draft.attachments.filter((file) => file.id !== id) })
  }
  const addFiles = async (files: ReadonlyArray<File>) => {
    if (!files.length || busy) return
    const current = reserveHomeDraftEdit(draft.person)
    setReading(true)
    const result = await readBrowserFiles(files, draft.attachments)
    if (!result.ok || !current() || !fieldRef.current) {
      setReading(false)
      if (!result.ok && current()) setProblem(result.message)
      return
    }
    const saved = await attempt(runtime, storeFiles(result.attachments))
    setReading(false)
    if (!fieldRef.current || !current()) {
      releaseDraftFiles(result.attachments)
      return
    }
    const restored = loadHomeDraft()
    const existing = !draft.person && restored.person ? restored.attachments : draft.attachments
    const batch = validateAttachmentBatch(result.attachments, existing)
    if (!batch.ok) {
      releaseDraftFiles(result.attachments)
      setProblem(batch.message)
      return
    }
    update({ ...draft, person: restored.person, prompt: fieldRef.current.value, attachments: [...existing, ...result.attachments] })
    if (saved.kind === "failed") setProblem(storageWarning)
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
  return { ...draft, error, setError: setProblem, busy, dragging, setDragging, fieldRef, fileInputRef, updatePrompt, updateTier, chooseDraft, removeAttachment, handleFileChange, handleDrop, handlePaste }
}
