// spec/projects/index.md, "Story: Start a project from a prompt"; spec/handoff/index.md, "Story: Connect the agent I already use"; spec/chat/index.md, "Story: Attach files to a prompt or message"
import { Badge, Button, cn, Input, Skeleton, Textarea } from "@repo/ui"
import { useState } from "react"
import { AttachmentChips } from "../../AttachmentChips.tsx"
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  clearSubmittedDraft,
  loadHomeDraft,
  saveHomeDraft,
  restoreHomeDraft,
} from "../../attachments.ts"
import { resolveFiles, storageWarning } from "../../drafts.vibe"
import type { ProjectRow } from "../../frames.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { type Kept, navigate } from "../../location.ts"
import { createProjectAndThread } from "../../projects.ts"
import { attempt } from "../../run.ts"
import type { Viewer } from "../../session.vibe"
import { type AppRuntime, projectsOf, useFrame, valueOf } from "../../shell/watches.ts"
import { to } from "../../shell/where.ts"
import { agentLaunchers } from "./agentLinks.ts"
import { AgentMark } from "./AgentMark.tsx"
import { browserOrigin } from "./code.ts"
import { Orbit, Showcase } from "./Showcase.tsx"
import { useProjectDraft } from "./useProjectDraft.tsx"

const statusOf = (project: ProjectRow): { readonly variant: "warning" | "info" | "success"; readonly label: string } => {
  if (project.settingUp !== undefined) return { variant: "info", label: "Setting up" }
  if (project.waiting > 0) return { variant: "warning", label: `${project.waiting} waiting` }
  if (project.running > 0) return { variant: "info", label: `${project.running} running` }
  return { variant: "success", label: "Ready" }
}

const copyPrompt = (text: string) => {
  if (typeof navigator === "undefined" || navigator.clipboard === undefined) return
  void navigator.clipboard.writeText(text).then(undefined, () => undefined)
}

function AgentBar({ draft }: { readonly draft: string }) {
  const { prompt, links } = agentLaunchers(draft, browserOrigin())
  return (
    <section aria-labelledby="open-in-agent-heading" className="mx-auto flex w-full max-w-3xl flex-col items-center gap-3">
      <h2 id="open-in-agent-heading" className="text-sm font-medium text-muted-foreground">
        Open in your agent
      </h2>
      <ul className="flex flex-wrap items-center justify-center gap-2.5">
        {links.map((link) => (
          <li key={link.id}>
            <a
              href={link.href}
              onClick={() => copyPrompt(prompt)}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-card px-3.5 py-2 text-sm font-medium text-foreground no-underline shadow-sm transition-colors hover:border-input hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <AgentMark agent={link.id} />
              <span>{link.label}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function RecentProjects({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const org = viewer.orgs[0]
  const frame = useFrame(runtime, org ? projectsOf(org.id) : undefined, "missing")
  if (org === undefined) return null
  const raw = valueOf(frame)?.projects
  const recent = raw
    ? [...raw].sort((a, b) => Number(b.waiting > 0) - Number(a.waiting > 0) || b.running - a.running).slice(0, 6)
    : undefined

  return (
    <section aria-labelledby="recent-projects-heading" className="mx-auto flex w-full max-w-3xl flex-col gap-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 id="recent-projects-heading" className="text-sm font-medium text-foreground">
            Recent projects
          </h2>
          {viewer.orgs.length > 1 ? (
            <span className="truncate text-xs text-muted-foreground">{org.name}</span>
          ) : null}
        </div>
        <Link to={to.org(org.id)} className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground no-underline transition-colors hover:text-foreground">
          All projects
          <Icon name="arrow" className="size-3" />
        </Link>
      </div>
      {frame.kind === "waiting" ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((n) => <Skeleton key={n} className="h-24 rounded-xl" />)}
        </div>
      ) : recent && recent.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {recent.map((project) => {
            const status = statusOf(project)
            return (
              <Link
                key={project.id}
                to={to.chat(org.id, project.id)}
                className="group flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 text-foreground no-underline shadow-sm transition-colors hover:border-input hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 truncate font-medium tracking-tight">{project.name}</span>
                  <Icon name="arrow" className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={status.variant} dot>{status.label}</Badge>
                  <span className="truncate font-mono text-xs text-muted-foreground">{project.id}</span>
                </div>
              </Link>
            )
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
          No projects yet in {org.name}. Describe what you want to build above to start one.
        </div>
      )}
    </section>
  )
}

export function Home({ runtime, viewer, kept }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly kept: Kept }) {
  const [starting, setStarting] = useState(false)
  const initial = loadHomeDraft()
  const {
    prompt, attachments, error: attachError, setError: setAttachError, busy, dragging, setDragging, fieldRef,
    fileInputRef, updatePrompt, removeAttachment, handleFileChange, handleDrop, handlePaste,
  } = useProjectDraft(runtime, { prompt: kept.prompt ?? initial.prompt, attachments: kept.attachments ?? initial.attachments }, starting)

  const start = async () => {
    if (busy) return
    const text = prompt.trim()
    if (!text && attachments.length === 0) return fieldRef.current?.focus()
    const saved = saveHomeDraft({ prompt: text, attachments })
    const home = viewer?.orgs[0]
    setStarting(true)
    if (!viewer || !home) {
      const verified = await attempt(runtime, resolveFiles(attachments, "saved"))
      setStarting(false)
      if (verified.kind === "failed" || !saved) {
        setAttachError(attachments.length ? storageWarning : "Allow storage in this tab to keep your prompt through sign-in.")
        return
      }
      const restored = restoreHomeDraft()
      if (restored.prompt !== text || restored.attachments.length !== attachments.length) {
        setAttachError("This browser could not restore your draft. Keep this tab open.")
        return
      }
      navigate(viewer ? "/start" : "/signin?mode=join")
      return
    }
    setAttachError(undefined)
    const outcome = await createProjectAndThread(runtime, {
      person: viewer.id,
      org: home.id,
      source: "prompt",
      prompt: text,
      attachments,
    })
    setStarting(false)
    if (!outcome.ok) {
      setAttachError(outcome.message)
      return
    }
    if (outcome.threadStarted) {
      clearSubmittedDraft({ prompt: text, attachments })
      navigate(to.chat(home.id, outcome.id), { kept: { sentTurn: { text, attachments } } })
      return
    }
    navigate(to.chat(home.id, outcome.id), {
      kept: {
        prompt: text,
        attachments,
        ...(outcome.threadError ? { threadError: outcome.threadError } : {}),
      },
    })
  }

  return (
    <div className="mx-auto flex w-full max-w-295 flex-col gap-16 md:gap-24">
      <section className="relative isolate pt-5 md:pt-10">
        <Orbit />
        <h1 className="mb-9 text-[clamp(2.5rem,15vw,7rem)] leading-[0.88] font-extrabold tracking-[-0.053em] uppercase md:text-[clamp(4rem,8.78vw,7.875rem)]">
          What will<br />you <span className="text-primary">build?</span>
        </h1>
        <form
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
          <AttachmentChips attachments={attachments} onRemove={removeAttachment} className="px-1 pt-0.5" />
          {attachError ? (
            <p role="alert" className="px-1 text-xs text-destructive">
              {attachError}
            </p>
          ) : null}
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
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
          {!viewer && (prompt.trim() || attachments.length > 0) ? <p className="px-1 text-xs text-muted-foreground">We’ll keep your draft in this tab while you sign in.</p> : null}
        </form>
      </section>
      {viewer ? <RecentProjects runtime={runtime} viewer={viewer} /> : null}
      <Showcase />
      <AgentBar draft={prompt} />
    </div>
  )
}
