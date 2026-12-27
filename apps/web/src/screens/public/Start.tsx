// spec/handoff/index.md, "Story: Connect the agent I already use"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/chat/index.md, "Story: Attach files to a prompt or message"; spec/identity/index.md, "An organization is named by its maker, and only an Owner renames it"
// spec/billing/index.md, "Story: Know what everything costs"
import { Alert, Button, cn, Input, Label, Textarea } from "@repo/ui"
import type { WorkspaceOffer } from "@vc/billing"
import { ids } from "@vc/kit"
import { Stream } from "effect"
import { useRef, useState } from "react"
import { ModelPicker } from "../../ModelPicker.tsx"
import { AttachmentChips } from "../../AttachmentChips.tsx"
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  clearSubmittedDraft,
  draftOwner,
  saveHomeDraft,
  submittedDraft,
} from "../../attachments.ts"
import { firstOpenWorkspace, rotatesMemberships, workspaceChoices, workspaceMemberships } from "../../frames.vibe"
import { Icon } from "../../Icon.tsx"
import { useLive } from "../../live.ts"
import { Link } from "../../Link.tsx"
import { type Kept, navigate, readWorkspace, trackVisit } from "../../location.ts"
import { createProjectAndThread } from "../../projects.ts"
import { billingHref, href, startHref, type StartReturn } from "../../routes.ts"
import { attempt } from "../../run.ts"
import { createOrganization, type OrgLink, type Viewer } from "../../session.vibe"
import { Settle } from "../../Settle.tsx"
import { may } from "../../shell/may.ts"
import type { AppRuntime } from "../../shell/watches.ts"
import { to } from "../../shell/where.ts"
import { type Vendor, vendors } from "./catalog.ts"
import { Recovery } from "./Closed.tsx"
import { OnYourComputer, VendorPicker } from "./ConnectAgent.tsx"
import { PageLoading } from "./PublicLayout.tsx"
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

type FirstOrganizationProps = {
  readonly runtime: AppRuntime
  readonly viewer: Viewer
  readonly kept: Kept
} & (
  | { readonly offer: WorkspaceOffer; readonly agent?: never; readonly onCreated?: never }
  | { readonly offer?: never; readonly agent?: Vendor; readonly onCreated: (org: OrgLink) => Promise<void> }
)

function FirstOrganization({ runtime, viewer, kept, agent, offer, onCreated }: FirstOrganizationProps) {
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
    const destination = agent ? { agent } : { step: "project" as const }
    if (first && !offer) navigate(startHref({ place: "start", ...destination }), { replace: true })
    const stillHere = trackVisit()
    const outcome = await attempt(runtime, createOrganization({ name: trimmed, slug }))
    if (!stillHere() || draftOwner() !== viewer.id) {
      setBusy(false)
      return
    }
    if (outcome.kind === "failed") {
      setBusy(false)
      setError(outcome.error?.reason ?? "Could not create your organization.")
      return
    }
    if (offer) return navigate(billingHref(outcome.value.id, offer), { replace: true })
    if (!first || agent) navigate(startHref({ place: "start", org: outcome.value.id, ...destination }), { replace: true })
    if (!agent) await onCreated(outcome.value)
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 pt-4 sm:pt-14">
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Step 1 of 2</p>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Name your organization</h1>
        <p className="text-sm text-muted-foreground">
          {offer && viewer.orgs.length
            ? `Only Owners and Billing members can manage plans. Create your own workspace to review ${offer.plan}.`
            : "Create a workspace for your projects and team. You can rename it anytime."}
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
  readonly runtime: AppRuntime
  readonly org: OrgLink
  readonly draft: ReturnType<typeof useProjectDraft>
  readonly onStart: () => Promise<void>
  readonly onSwitchToAgent: () => void
}

function FirstProject({ runtime, org, draft, onStart, onSwitchToAgent }: FirstProjectProps) {
  const {
    prompt, tier = "Normal", attachments, error, busy, dragging, setDragging, fieldRef,
    fileInputRef, updatePrompt, updateTier, removeAttachment, handleFileChange, handleDrop, handlePaste,
  } = draft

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
          void onStart()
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
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
              event.preventDefault()
              void onStart()
            }
          }}
          className="min-h-28 resize-none border-0 bg-transparent px-1 py-1 text-base focus-visible:ring-0"
        />
        <AttachmentChips attachments={attachments} onRemove={removeAttachment} disabled={busy} className="px-1 pt-0.5" />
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
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <button
          type="button"
          className="cursor-pointer transition-colors hover:text-foreground hover:underline"
          disabled={busy}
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
  readonly destination: StartReturn
}

export function Start(props: StartProps) {
  const { runtime, viewer, destination: { offer } } = props
  if (!offer) return <ProjectStart {...props} />
  if (!viewer.orgs.length) return <FirstOrganization runtime={runtime} viewer={viewer} kept={{}} offer={offer} />
  return <PlanStart runtime={runtime} viewer={viewer} offer={offer} />
}

function PlanStart({ runtime, viewer, offer }: Pick<StartProps, "runtime" | "viewer"> & { readonly offer: WorkspaceOffer }) {
  const ids = viewer.orgs.map((org) => org.id)
  const [revision, setRevision] = useState(0)
  const membership = useLive(runtime, `plan/${viewer.id}/${ids.join("/")}/${revision}`, () => workspaceMemberships(viewer.id, ids))
  const frames = membership.kind === "value" ? membership.value.frames : []
  const waiting = frames.some((state) => state.kind === "waiting")
  if (membership.kind === "waiting" || (membership.kind === "value" && waiting && !membership.value.expired)) return <PageLoading>Your organizations</PageLoading>
  const incomplete = membership.kind === "failed" || waiting || frames.some((state) => state.kind === "failed" && state.trouble === "broken")
  const eligible = viewer.orgs.filter((_, index) => {
    const member = frames[index]
    return member?.kind === "value" && member.value.phase === "Active" && !member.value.suspended && may(member.value.role, "topUp")
  })
  if (!incomplete && !eligible.length) return <FirstOrganization runtime={runtime} viewer={viewer} kept={{}} offer={offer} />
  if (!incomplete && eligible.length === 1) {
    const home = billingHref(eligible[0].id, offer)
    return <><PageLoading /><Settle runtime={runtime} id={home} facts={() => Stream.make({ home })} /></>
  }
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 pt-8">
      <h1 className="text-2xl font-semibold tracking-tight">Choose a workspace for {offer.plan}</h1>
      {eligible.map(({ id, name }) => <Button asChild variant="outline" key={id}><Link to={billingHref(id, offer)}>{name}</Link></Button>)}
      {incomplete ? <>
        <Alert variant="warn">Could not verify all your billing permissions.</Alert>
        <Button onClick={() => setRevision(revision + 1)}>Try again</Button>
      </> : null}
    </div>
  )
}

function ProjectStart({ runtime, viewer, destination }: StartProps) {
  const { agent, step, org } = destination
  const [starting, setStarting] = useState(false)
  const draft = useProjectDraft(runtime, viewer.id, starting)
  const { tier = "Normal", prompt, attachments, error, setError, updateTier } = draft
  const promptText = prompt || undefined
  const effectiveKept: Kept = {
    tier,
    ...(promptText === undefined ? {} : { prompt: promptText }),
    ...(attachments.length > 0 ? { attachments } : {}),
  }
  const vendor = agent ?? named(promptText) ?? "claude"
  const setup = step === "organization" || (!org && viewer.orgs.length === 0)
  const targets = setup ? [] : viewer.orgs.filter((item) => !org || item.id === org)
  const orgIds = targets.map((item) => item.id)
  const [revision, setRevision] = useState(0)
  const target = useLive(runtime, `start/${viewer.id}/${orgIds.join("/")}/${revision}`, () => workspaceChoices(viewer.id, orgIds, "build"))
  const canStartInBrowser = Boolean(promptText?.trim()) || attachments.length > 0

  const launchFromPrompt = async (org: OrgLink) => {
    if (draft.busy) return
    const text = prompt.trim()
    if (!text && !attachments.length) {
      setError("Describe what you want to build to start your project.")
      draft.fieldRef.current?.focus()
      return
    }
    saveHomeDraft({ person: viewer.id, prompt: text, tier, attachments })
    setStarting(true)
    setError(undefined)
    const stillHere = trackVisit()
    if (rotatesMemberships(orgIds)) {
      const fresh = await readWorkspace(runtime, firstOpenWorkspace(viewer.id, orgIds, "build"), viewer.id)
      if (fresh.kind === "left" || !stillHere() || draftOwner() !== viewer.id || !submittedDraft({ person: viewer.id, prompt: text, tier, attachments })) {
        setStarting(false)
        return
      }
      if (fresh.kind !== "ok" || fresh.value.kind !== "open" || fresh.value.org !== org.id) {
        setStarting(false)
        setRevision((current) => current + 1)
        setError("Your organization access changed. Check the workspace before starting.")
        return
      }
    }
    const outcome = await createProjectAndThread(runtime, {
      person: viewer.id,
      org: org.id,
      source: "prompt",
      tier,
      prompt: text,
      attachments,
    })
    setStarting(false)
    if (outcome.ok && outcome.threadStarted) {
      clearSubmittedDraft({ person: viewer.id, prompt: text, tier, attachments })
    }
    if (!stillHere()) return
    if (!outcome.ok) {
      setError(outcome.message)
      return
    }
    if (outcome.threadStarted) {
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
    if (draft.busy || (!prompt.trim() && !attachments.length)) return
    const stillHere = trackVisit()
    setStarting(true)
    const checked = await readWorkspace(runtime, firstOpenWorkspace(viewer.id, [org.id], "build"), viewer.id)
    setStarting(false)
    if (!stillHere() || draftOwner() !== viewer.id || checked.kind !== "ok" || checked.value.kind !== "open") return
    if (submittedDraft({ person: viewer.id, prompt, tier, attachments })) await launchFromPrompt(org)
  }

  if (setup) return <FirstOrganization runtime={runtime} viewer={viewer} kept={effectiveKept} agent={agent} onCreated={handleOrgCreated} />
  const choice = target.kind === "value" ? target.value : target
  if (choice.kind === "waiting") return <PageLoading>Your organizations</PageLoading>
  if (choice.kind === "failed" || choice.kind === "unavailable") {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4 pt-8">
        <h1 role="alert" className="font-semibold text-destructive">Could not check your organizations.</h1>
        <Button onClick={() => setRevision(revision + 1)}>Try again</Button>
        <Link to={href("/account/closed", {}, { agent })}>Organization recovery</Link>
      </div>
    )
  }
  if (choice.kind === "closed") return <Recovery runtime={runtime} viewer={viewer} closedOrg={org} agent={agent} targets={targets} members={choice.members} />
  const homeOrg = targets.find((item) => item.id === choice.org)
  if (!homeOrg) return <h1 role="alert" className="font-semibold text-destructive">Could not check your organizations.</h1>
  if (choice.kind === "billing") {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4 pt-8">
        <h1 className="text-2xl font-semibold tracking-tight">Builder access needed</h1>
        <Said text={promptText} attachments={attachments} />
        <p>Billing members can manage payments. Ask an Owner or Admin for a builder role, or create your own organization.</p>
        <Button asChild><Link to={startHref({ place: "start", step: "organization", agent })}>Create organization</Link></Button>
        <Link to={to.org(homeOrg.id)}>Open {homeOrg.name}</Link>
      </div>
    )
  }

  const selected = ids.parse("OrgId", homeOrg.id)
  const connect = (agent: Vendor, replace = false) => navigate(startHref({ place: "start", org: selected, agent }), { replace })
  const edit = (
    <Button variant="outline" disabled={starting} onClick={() => navigate(startHref({ place: "start", org: selected, agent, step: "project" }))}>
      {canStartInBrowser ? "Edit brief" : "Start a project here"}
    </Button>
  )

  if (canStartInBrowser && !agent && step !== "project") {
    return (
      <div className="mx-auto flex max-w-xl flex-col gap-6 pt-8">
        <h1 className="text-3xl font-bold tracking-tight">Start in {homeOrg.name}</h1>
        <Said text={promptText} attachments={attachments} />
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        <div className="flex flex-wrap gap-3">
          <ModelPicker runtime={runtime} tier={tier} disabled={starting} onChange={updateTier} side="bottom" />
          <Button disabled={draft.busy} loading={draft.busy} onClick={() => void launchFromPrompt(homeOrg)}>Start in browser</Button>
          {edit}
          <Button variant="ghost" disabled={starting} onClick={() => connect(vendor)}>Connect your agent</Button>
        </div>
      </div>
    )
  }

  if (step === "project") {
    return (
      <FirstProject
        runtime={runtime}
        org={homeOrg}
        draft={draft}
        onStart={() => launchFromPrompt(homeOrg)}
        onSwitchToAgent={() => connect(vendor)}
      />
    )
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-8 pt-2 sm:pt-10">
      <h1 className="text-2xl font-semibold tracking-tight">Connect your agent</h1>
      <Said text={promptText} attachments={attachments} />
      <VendorPicker vendor={vendor} disabled={starting} onPick={(next) => connect(next, true)} />
      <OnYourComputer vendor={vendor} back="/start" org={selected} />
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <p className="w-full text-sm text-muted-foreground">Or build in {homeOrg.name} with Slop.</p>
        {canStartInBrowser ? (
          <>
            <ModelPicker runtime={runtime} tier={tier} disabled={starting} onChange={updateTier} />
            <Button disabled={draft.busy} loading={draft.busy} onClick={() => void launchFromPrompt(homeOrg)}>Start in browser</Button>
          </>
        ) : null}
        {edit}
      </div>
    </div>
  )
}
