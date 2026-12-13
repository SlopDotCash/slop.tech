// spec/handoff/index.md, "Story: Connect the agent I already use"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/chat/index.md, "Story: Attach files to a prompt or message"; spec/identity/index.md, "An organization is named by its maker, and only an Owner renames it"
import { Alert, Button, cn, Input, Label, Textarea } from "@repo/ui"
import { useRef, useState } from "react"
import type { SurplusTier } from "@vc/kit"
import { ModelPicker } from "../../ModelPicker.tsx"
import { AttachmentChips } from "../../AttachmentChips.tsx"
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  clearSubmittedDraft,
  loadHomeDraft,
  type PromptAttachment,
  saveHomeDraft,
} from "../../attachments.ts"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { type Kept, navigate } from "../../location.ts"
import { createProjectAndThread } from "../../projects.ts"
import { href } from "../../routes.ts"
import { attempt } from "../../run.ts"
import { createOrganization, type OrgLink, type Viewer } from "../../session.vibe"
import type { AppRuntime } from "../../shell/watches.ts"
import { to } from "../../shell/where.ts"
import { isVendor, type Vendor, vendors } from "./catalog.ts"
import { OnYourComputer, VendorPicker } from "./ConnectAgent.tsx"
import { Said } from "./Said.tsx"
import { useProjectDraft } from "./useProjectDraft.tsx"

const named = (prompt: string | undefined): Vendor | undefined =>
  (Object.keys(vendors) as Vendor[]).find((id) => prompt !== undefined && new RegExp(`\\b(${vendors[id].name}|${vendors[id].harness})\\b`, "i").test(prompt))

const slugify = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "organization"

const suggestedOrgName = (viewer: Viewer): string => {
  const emailName = viewer.email.split("@")[0]?.split(/[._+-]+/).filter(Boolean)
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1)).join(" ")
  const profileName = viewer.name.trim()
  return profileName && profileName !== viewer.email ? profileName : emailName || "My Studio"
}

interface FirstOrganizationProps {
  readonly runtime: AppRuntime
  readonly viewer: Viewer
  readonly kept: Kept
  readonly onCreated: (org: OrgLink) => Promise<void>
}

function FirstOrganization({ runtime, viewer, kept, onCreated }: FirstOrganizationProps) {
  const suggestion = suggestedOrgName(viewer)
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const inputRef = useRef<HTMLInputElement>(null)
  const suffix = viewer.id.toLowerCase().replace(/[^a-z0-9]/g, "").slice(-16) || "1"

  const create = async () => {
    const trimmed = name.trim()
    if (!trimmed) {
      setError("Enter a name for your organization.")
      inputRef.current?.focus()
      return
    }
    const prefix = slugify(trimmed).slice(0, 23).replace(/-+$/, "") || "org"
    const slug = `${prefix}-${suffix}`
    if (viewer.orgs.some((item) => item.slug === slug)) {
      setError("An organization with that address already exists. Try another name.")
      return
    }
    setBusy(true)
    setError(undefined)
    const first = viewer.orgs.length === 0
    if (first) navigate("/start?step=project", { replace: true, kept })
    const outcome = await attempt(runtime, createOrganization({ name: trimmed, slug }))
    if (outcome.kind === "failed") {
      setBusy(false)
      setError(outcome.error?.reason ?? "Could not create your organization.")
      return
    }
    if (!first) navigate(href("/start", {}, { step: "project", org: outcome.value.id }), { replace: true, kept })
    await onCreated(outcome.value)
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 pt-4 sm:pt-14">
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Step 1 of 2</p>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Name your organization</h1>
        <p className="text-sm text-muted-foreground">
          Create a workspace for your projects and team. You can rename it anytime.
        </p>
      </div>
      <Said text={kept.prompt} attachments={kept.attachments ?? []} />
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void create()
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="org-name">Organization name</Label>
          <Input
            ref={inputRef}
            id="org-name"
            aria-label="Organization name"
            autoFocus
            autoComplete="organization"
            placeholder={suggestion}
            value={name}
            disabled={busy}
            aria-invalid={error !== undefined || undefined}
            onChange={(event) => {
              setName(event.target.value)
              if (error) setError(undefined)
            }}
          />
        </div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        <Button type="submit" size="lg" disabled={busy} loading={busy} className="w-full">
          Continue
        </Button>
      </form>
    </div>
  )
}

interface FirstProjectProps {
  readonly person: Viewer["id"]
  readonly runtime: AppRuntime
  readonly org: OrgLink
  readonly initialPrompt: string
  readonly initialTier: SurplusTier
  readonly initialAttachments: ReadonlyArray<PromptAttachment>
  readonly initialError: string | undefined
  readonly autoStarting: boolean
  readonly onSwitchToAgent: () => void
}

function FirstProject({ runtime, person, org, initialPrompt, initialTier, initialAttachments, initialError, autoStarting, onSwitchToAgent }: FirstProjectProps) {
  const [starting, setStarting] = useState(false)
  const {
    prompt, tier = "Normal", attachments, error, setError, busy, dragging, setDragging, fieldRef,
    fileInputRef, updatePrompt, updateTier, removeAttachment, handleFileChange, handleDrop, handlePaste,
  } = useProjectDraft(runtime, { person, prompt: initialPrompt, tier: initialTier, attachments: initialAttachments }, starting || autoStarting)
  const displayError = error ?? initialError

  const start = async () => {
    if (busy) return
    const text = prompt.trim()
    if (!text && attachments.length === 0) {
      setError("Describe what you want to build to start your project.")
      fieldRef.current?.focus()
      return
    }
    setStarting(true)
    setError(undefined)
    saveHomeDraft({ person, prompt: text, tier, attachments })
    const outcome = await createProjectAndThread(runtime, {
      person,
      org: org.id,
      source: "prompt",
      tier,
      prompt: text,
      attachments,
    })
    setStarting(false)
    if (!outcome.ok) {
      setError(outcome.message)
      return
    }
    if (outcome.threadStarted) {
      clearSubmittedDraft({ person, prompt: text, tier, attachments })
      navigate(to.chat(org.id, outcome.id), { replace: true, kept: { sentTurn: { text, tier, attachments } } })
      return
    }
    navigate(to.chat(org.id, outcome.id), {
      replace: true,
      kept: {
        tier,
        prompt: text,
        attachments,
        ...(outcome.threadError ? { threadError: outcome.threadError } : {}),
      },
    })
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6 pt-4 sm:pt-14">
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Step 2 of 2 · {org.name}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Start your first project</h1>
        <p className="text-sm text-muted-foreground">
          Describe what you want to build and we’ll open your project chat.
        </p>
      </div>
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
          "flex w-full flex-col gap-2 rounded-xl border border-input bg-card p-3 shadow-sm transition-all focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20",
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
        <Textarea
          ref={fieldRef}
          aria-label="What do you want to build?"
          autoFocus
          placeholder="A todo app with tags, due dates, and daily reminders"
          value={prompt}
          disabled={busy}
          onChange={(event) => updatePrompt(event.target.value)}
          onPaste={handlePaste}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              void start()
            }
          }}
          className="min-h-28 resize-none border-0 bg-transparent px-1 py-1 text-base focus-visible:ring-0"
        />
        <AttachmentChips attachments={attachments} onRemove={removeAttachment} className="px-1 pt-0.5" />
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <ModelPicker runtime={runtime} tier={tier} disabled={busy} onChange={updateTier} />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="h-8 gap-1.5 px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <Icon name="paperclip" className="size-3.5" />
              Add files
            </Button>
            <span className="hidden text-xs text-muted-foreground sm:inline">⌘↵ to start</span>
          </div>
          <Button type="submit" disabled={busy} loading={busy} className="ml-auto">
            <Icon name="arrow" className="size-3.5" />
            Start project
          </Button>
        </div>
      </form>
      {displayError ? <Alert variant="destructive">{displayError}</Alert> : null}
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <button
          type="button"
          className="cursor-pointer transition-colors hover:text-foreground hover:underline"
          onClick={onSwitchToAgent}
        >
          Connect your coding agent instead
        </button>
        <Link to={to.org(org.id)} className="text-muted-foreground no-underline transition-colors hover:text-foreground hover:underline">
          Open workspace
        </Link>
      </div>
    </div>
  )
}

interface StartProps {
  readonly runtime: AppRuntime
  readonly viewer: Viewer
  readonly agent: string | null
  readonly step?: string | null
  readonly org?: string | null
  readonly kept: Kept
}

export function Start({ runtime, viewer, agent, step, org, kept }: StartProps) {
  const [picked, setPicked] = useState<Vendor | undefined>(undefined)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const [showAgent, setShowAgent] = useState(false)
  const [justCreated, setJustCreated] = useState(false)
  const stored = loadHomeDraft()
  const [tier, setTier] = useState<SurplusTier>(kept.tier ?? stored.tier ?? "Normal")
  const promptText = kept.prompt ?? (stored.prompt || undefined)
  const attachments = kept.attachments && kept.attachments.length > 0 ? kept.attachments : stored.attachments
  const chooseTier = (next: SurplusTier) => {
    setTier(next)
    const saved = saveHomeDraft({ person: viewer.id, prompt: promptText ?? "", tier: next, attachments })
    setError(saved ? undefined : "Keep this tab open. Your browser could not save your model choice.")
  }
  const effectiveKept: Kept = {
    tier,
    ...(promptText === undefined ? {} : { prompt: promptText }),
    ...(attachments.length > 0 ? { attachments } : {}),
  }
  const vendor = picked ?? (isVendor(agent) ? agent : named(promptText) ?? "claude")
  const homeOrg = step === "organization" ? undefined : org ? viewer.orgs.find((item) => item.id === org) : viewer.orgs[0]
  const canStartInBrowser = homeOrg !== undefined && (Boolean(promptText?.trim()) || attachments.length > 0)

  const launchFromPrompt = async (org: OrgLink) => {
    const text = promptText?.trim() ?? ""
    setStarting(true)
    setError(undefined)
    const outcome = await createProjectAndThread(runtime, {
      person: viewer.id,
      org: org.id,
      source: "prompt",
      tier,
      prompt: text,
      attachments,
    })
    setStarting(false)
    if (!outcome.ok) {
      setError(outcome.message)
      return
    }
    if (outcome.threadStarted) {
      clearSubmittedDraft({ person: viewer.id, prompt: text, tier, attachments })
      navigate(to.chat(org.id, outcome.id), { replace: true, kept: { sentTurn: { text, tier, attachments } } })
      return
    }
    navigate(to.chat(org.id, outcome.id), {
      replace: true,
      kept: {
        ...effectiveKept,
        ...(outcome.threadError ? { threadError: outcome.threadError } : {}),
      },
    })
  }

  const handleOrgCreated = async (org: OrgLink) => {
    setJustCreated(true)
    setShowAgent(false)
    if (Boolean(promptText?.trim()) || attachments.length > 0) {
      await launchFromPrompt(org)
    }
  }

  if (homeOrg === undefined) {
    return <FirstOrganization runtime={runtime} viewer={viewer} kept={effectiveKept} onCreated={handleOrgCreated} />
  }

  if (canStartInBrowser && !showAgent && !agent && step !== "project") {
    return (
      <div className="mx-auto flex max-w-xl flex-col gap-6 pt-8">
        <h1 className="text-3xl font-bold tracking-tight">Start in {homeOrg.name}</h1>
        <Said text={promptText} attachments={attachments} />
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        <div className="flex flex-wrap gap-3">
          <ModelPicker runtime={runtime} tier={tier} disabled={starting} onChange={chooseTier} side="bottom" />
          <Button disabled={starting} loading={starting} onClick={() => void launchFromPrompt(homeOrg)}>Start in browser</Button>
          <Button variant="ghost" disabled={starting} onClick={() => setShowAgent(true)}>Connect your agent</Button>
        </div>
      </div>
    )
  }

  if (!showAgent && (step === "project" || justCreated)) {
    return (
      <FirstProject
        runtime={runtime}
        person={viewer.id}
        org={homeOrg}
        initialPrompt={promptText ?? ""}
        initialTier={tier}
        initialAttachments={attachments}
        initialError={error}
        autoStarting={starting}
        onSwitchToAgent={() => setShowAgent(true)}
      />
    )
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-8 pt-2 sm:pt-10">
      <h1 className="text-2xl font-semibold tracking-tight">Connect your agent</h1>
      <Said text={promptText} attachments={attachments} />
      <VendorPicker vendor={vendor} onPick={setPicked} />
      <OnYourComputer vendor={vendor} back="/start" kept={effectiveKept} />
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {canStartInBrowser ? (
        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <span className="text-sm text-muted-foreground">Or begin right in {homeOrg.name} with your prompt{attachments.length > 0 ? " and files" : ""}.</span>
          <ModelPicker runtime={runtime} tier={tier} disabled={starting} onChange={chooseTier} />
          <Button variant="outline" size="sm" disabled={starting} loading={starting} onClick={() => void launchFromPrompt(homeOrg)}>
            Start in browser
          </Button>
        </div>
      ) : null}
    </div>
  )
}
