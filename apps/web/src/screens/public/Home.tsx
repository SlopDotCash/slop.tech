// spec/projects/index.md, "Story: Start a project from a prompt"; spec/handoff/index.md, "Story: Connect the agent I already use"; spec/chat/index.md, "Story: Attach files to a prompt or message"
import { Button, cn, Input, Textarea, writeClipboard } from "@repo/ui"
import type { PersonId } from "@vc/kit"
import { useState } from "react"
import { ModelPicker } from "../../ModelPicker.tsx"
import { AttachmentChips } from "../../AttachmentChips.tsx"
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  clearSubmittedDraft,
  hasPreviousHomeDraft,
  saveHomeDraft,
} from "../../attachments.ts"
import { verifySignInDraft } from "../../drafts.vibe"
import { draftDestination } from "../../frames.vibe"
import { Icon } from "../../Icon.tsx"
import { navigate, readWorkspace } from "../../location.ts"
import { createProjectAndThread } from "../../projects.ts"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../shell/watches.ts"
import { to } from "../../shell/where.ts"
import { agentLaunchers } from "./agentLinks.ts"
import { AgentMark } from "./AgentMark.tsx"
import { browserOrigin } from "./code.ts"
import { Assembly } from "./Assembly.tsx"
import { Showcase } from "./Showcase.tsx"
import { useProjectDraft } from "./useProjectDraft.tsx"

function AgentBar({ draft, files }: { readonly draft: string; readonly files: boolean }) {
  const [receipt, setReceipt] = useState<{ readonly prompt: string; readonly ok?: boolean }>()
  const { prompt, links } = agentLaunchers(draft, browserOrigin())
  const copyPrompt = async () => {
    const request = { prompt }
    setReceipt(request)
    const ok = await writeClipboard(prompt)
    setReceipt((current) => current === request ? { prompt, ok } : current)
  }
  return (
    <section data-story='spec/handoff/index.md, "Story: Connect the agent I already use"' aria-labelledby="open-in-agent-heading" className="mx-auto flex w-full max-w-3xl flex-col items-center gap-3">
      <h2 id="open-in-agent-heading" className="text-sm font-medium text-muted-foreground">
        Open in your agent
      </h2>
      <ul className="grid w-full max-w-sm grid-cols-2 gap-2.5 sm:flex sm:max-w-none sm:flex-wrap sm:justify-center">
        {links.map((link) => (
          <li key={link.id}>
            <a
              href={link.href}
              aria-describedby="agent-handoff"
              onClick={() => void copyPrompt()}
              className="flex h-full min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-card p-2 text-sm font-medium text-foreground no-underline shadow-sm transition-colors hover:border-input hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:px-3.5"
            >
              <AgentMark agent={link.id} />
              <span>{link.label}</span>
            </a>
          </li>
        ))}
      </ul>
      <p id="agent-handoff" className="text-center text-sm text-muted-foreground">
        Grok Build opens Cursor. ChatGPT Desktop opens Codex. We’ll try to copy your prompt.
        {files ? " Only text goes to your agent. Attach your files again there." : null}
      </p>
      {receipt?.prompt === prompt && receipt.ok !== undefined ? (
        <div role="status" className="w-full text-center text-sm">
          {receipt.ok ? "Prompt copied. If your agent didn’t open, paste it there." : (
            <label>
              Couldn’t copy automatically. Select this prompt and paste it in your agent.
              <Textarea readOnly value={prompt} onFocus={(event) => event.currentTarget.select()} className="mt-2" />
            </label>
          )}
        </div>
      ) : null}
    </section>
  )
}

interface HomeProps {
  readonly runtime: AppRuntime
  readonly person: PersonId | undefined
  readonly retryIdentity: (() => void) | undefined
}

export function Home({ runtime, person, retryIdentity }: HomeProps) {
  const [starting, setStarting] = useState(false)
  const previous = person && hasPreviousHomeDraft(person)
  const {
    prompt, tier = "Normal", attachments, error: attachError, setError: setAttachError, busy, dragging, setDragging, fieldRef,
    fileInputRef, updatePrompt, updateTier, chooseDraft, removeAttachment, handleFileChange, handleDrop, handlePaste,
  } = useProjectDraft(runtime, person, starting)

  const start = async () => {
    if (busy) return
    const text = prompt.trim()
    if (!text && attachments.length === 0) return fieldRef.current?.focus()
    saveHomeDraft({ person, prompt: text, tier, attachments })
    setStarting(true)
    setAttachError(undefined)
    retryIdentity?.()
    const destination = await readWorkspace(runtime, draftDestination(person), person)
    if (!fieldRef.current) return
    if (destination.kind === "left") {
      setStarting(false)
      return
    }
    if (destination.kind === "failed") {
      setStarting(false)
      setAttachError(destination.error?.reason ?? "Could not check your session. Try again.")
      return
    }
    const home = destination.value
    if (home.kind === "continue") {
      setStarting(false)
      navigate(home.to)
      return
    }
    if (home.kind === "signin") {
      const verified = await attempt(runtime, verifySignInDraft())
      if (!fieldRef.current) return
      setStarting(false)
      if (verified.kind === "failed") {
        setAttachError(verified.error ?? "This browser could not restore your draft. Keep this tab open.")
        return
      }
      navigate(home.to)
      return
    }
    const outcome = await createProjectAndThread(runtime, {
      person: home.person,
      org: home.org,
      source: "prompt",
      tier,
      prompt: text,
      attachments,
    })
    if (outcome.ok && outcome.threadStarted) {
      clearSubmittedDraft({ person: home.person, prompt: text, tier, attachments })
    }
    if (!fieldRef.current) return
    setStarting(false)
    if (!outcome.ok) {
      setAttachError(outcome.message)
      return
    }
    if (outcome.threadStarted) {
      navigate(to.chat(home.org, outcome.id), { kept: { sentTurn: { text, tier, attachments } } })
      return
    }
    navigate(to.chat(home.org, outcome.id), {
      kept: {
        tier,
        prompt: text,
        attachments,
        ...(outcome.threadError ? { threadError: outcome.threadError } : {}),
      },
    })
  }

  return (
    <div className="mx-auto flex w-full max-w-295 flex-col gap-16 md:gap-24">
      <section className="relative isolate pt-5 md:pt-10">
        <Assembly />
        <h1 className="mb-9 text-[11.35vw] leading-[0.88] font-extrabold tracking-[-0.053em] uppercase md:text-[clamp(4rem,8.78vw,7.875rem)]">
          What will<br />you <span className="text-primary">build?</span>
        </h1>
        <form
          data-story='spec/projects/index.md, "Story: Start a project from a prompt"'
          data-dragging={dragging ? "true" : "false"}
          onDragEnter={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
          }}
          onDrop={handleDrop}
          className={cn(
            "flex w-full max-w-180 flex-col gap-2 rounded-xl border border-input bg-card p-4 transition-colors md:w-[61%] focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20",
            dragging && "border-ring bg-accent/20 ring-2 ring-ring/20",
          )}
          onSubmit={(event) => {
            event.preventDefault()
            void start()
          }}
        >
          <span className="sr-only">
            <Input
              ref={fileInputRef}
              type="file"
              accept={ALLOWED_ATTACHMENT_ACCEPT}
              multiple
              aria-label="Add files"
              disabled={busy}
              onChange={handleFileChange}
            />
          </span>
          <label className="sr-only" htmlFor="app-brief">What do you want to build?</label>
          <Textarea
            ref={fieldRef}
            id="app-brief"
            aria-label="What do you want to build?"
            placeholder="Describe the app you want to build…"
            value={prompt}
            disabled={starting}
            onChange={(event) => updatePrompt(event.target.value)}
            onPaste={handlePaste}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void start()
              }
            }}
            className="min-h-20 resize-none border-0 bg-transparent px-1 py-1 text-lg font-medium shadow-none focus-visible:ring-0"
          />
          <AttachmentChips attachments={attachments} onRemove={removeAttachment} disabled={busy} className="px-1 pt-0.5" />
          {previous ? (
            <div className="flex flex-wrap items-center gap-2 px-1">
              <span className="text-xs text-muted-foreground">Choose which draft to keep.</span>
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => chooseDraft("restore")}>Restore saved draft</Button>
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => chooseDraft("keep")}>Keep current</Button>
            </div>
          ) : null}
          {retryIdentity ? (
            <div className="flex flex-wrap items-center gap-2 px-1">
              <span className="text-xs text-muted-foreground">We couldn’t check your sign-in.</span>
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={retryIdentity}>Try again</Button>
            </div>
          ) : null}
          {attachError ? (
            <p role="alert" className="px-1 text-xs text-destructive">
              {attachError}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <ModelPicker runtime={runtime} tier={tier} disabled={starting} onChange={updateTier} />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                title="Attach images, PDFs and other files"
                className="h-11 gap-2 px-2 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                <Icon name="paperclip" className="size-3.5" />
                Add files
              </Button>
            </div>
            <Button type="submit" disabled={busy} loading={busy} className="ml-auto h-12 px-5 text-base font-bold">
              Start <Icon name="arrow" className="size-4" />
            </Button>
          </div>
          {!person && !busy && !attachError && (prompt.trim() || attachments.length > 0) ? <p className="px-1 text-xs text-muted-foreground">We’ll keep your draft in this tab while you sign in.</p> : null}
        </form>
      </section>
      <AgentBar draft={prompt} files={attachments.length > 0} />
      <Showcase />
    </div>
  )
}
