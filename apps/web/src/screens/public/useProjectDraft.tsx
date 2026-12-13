// spec/chat/index.md, "Story: Attach files to a prompt or message"; spec/projects/index.md, "Story: Start a project from a prompt"
import { type ChangeEvent, type ClipboardEvent, type DragEvent, useRef, useState, useSyncExternalStore } from "react"
import { type HomeDraft, draftOwner, homeDraftUnsaved, loadHomeDraft, readBrowserFiles, releaseDraftFiles, beginHomeFiles, homeFileRead, resolveHomeDraft, saveHomeDraft, subscribeHomeDraft, validateAttachmentBatch } from "../../attachments.ts"
import { storageWarning, storeFiles } from "../../drafts.vibe"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../shell/watches.ts"

export function useHomeDraft(person?: string): HomeDraft {
  const current = useSyncExternalStore(subscribeHomeDraft, loadHomeDraft, loadHomeDraft)
  return current.person && current.person !== person ? { person, prompt: "", attachments: [] } : { ...current, person }
}

export function useHomeFiles(person?: string) {
  const files = useSyncExternalStore(subscribeHomeDraft, homeFileRead, homeFileRead)
  const visible = !draftOwner() || draftOwner() === person
  const error = files.kind === "failed" ? files.message : homeDraftUnsaved() ? "This browser could not save your draft. Keep this tab open." : undefined
  return { reading: files.kind === "reading", error: visible ? error : undefined }
}

export function useProjectDraft(runtime: AppRuntime, person: string | undefined, submitting: boolean) {
  const draft = useHomeDraft(person)
  const [problem, setProblem] = useState<string>()
  const files = useHomeFiles(person)
  const error = problem ?? files.error
  const [dragging, setDragging] = useState(false)
  const busy = submitting || files.reading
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
    const read = beginHomeFiles(draft.person)
    if (!read) return
    setProblem(undefined)
    const result = await readBrowserFiles(files, draft.attachments)
    if (!result.ok) return read.finish(result.message)
    if (!read.current()) return
    const saved = await attempt(runtime, storeFiles(result.attachments))
    if (!read.current()) {
      releaseDraftFiles(result.attachments)
      return
    }
    const current = loadHomeDraft()
    const batch = validateAttachmentBatch(result.attachments, current.attachments)
    if (!batch.ok) {
      releaseDraftFiles(result.attachments)
      return read.finish(batch.message)
    }
    saveHomeDraft({ ...current, attachments: [...current.attachments, ...result.attachments] })
    read.finish(saved.kind === "failed" ? storageWarning : undefined)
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
