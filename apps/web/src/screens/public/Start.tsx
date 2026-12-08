// spec/handoff/index.md, "Story: Connect the agent I already use"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/chat/index.md, "Story: Attach files to a prompt or message"; spec/identity/index.md, "An organization is named by its maker, and only an Owner renames it"
import { Alert, Button } from "@repo/ui"
import { useState } from "react"
import { clearHomeDraft, loadHomeDraft, toAttachmentInput } from "../../attachments.ts"
import { type Kept, navigate } from "../../location.ts"
import { attempt } from "../../run.ts"
import { createOrganization, type Viewer } from "../../session.vibe"
import type { AppRuntime } from "../../shell/watches.ts"
import { to } from "../../shell/where.ts"
import { callTool } from "../../transport.vibe"
import { isVendor, type Vendor, vendors } from "./catalog.ts"
import { OnYourComputer, VendorPicker } from "./ConnectAgent.tsx"
import { Said } from "./Said.tsx"

const named = (prompt: string | undefined): Vendor | undefined =>
  (Object.keys(vendors) as Vendor[]).find((id) => prompt !== undefined && new RegExp(`\\b(${vendors[id].name}|${vendors[id].harness})\\b`, "i").test(prompt))

const slugify = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "new-project"

function FirstOrganization({ runtime, viewer, kept }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly kept: Kept }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const emailName = viewer.email.split("@")[0]?.split(/[._+-]+/).filter(Boolean)
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1)).join(" ")
  const profileName = viewer.name.trim()
  const name = profileName && profileName !== viewer.email ? profileName : emailName || "My organization"
  const prefix = slugify(name).slice(0, 23).replace(/-+$/, "")
  const suffix = viewer.id.toLowerCase().replace(/[^a-z0-9]/g, "").slice(-16)
  const create = async () => {
    setBusy(true)
    setError(undefined)
    const outcome = await attempt(runtime, createOrganization({ name, slug: `${prefix}-${suffix}` }))
    if (outcome.kind === "ok") {
      navigate(to.org(outcome.value.id), { replace: true, kept })
      return
    }
    setBusy(false)
    setError(outcome.error?.reason ?? "Could not create your organization.")
  }
  return (
    <div className="mx-auto flex max-w-xl flex-col items-start gap-6 pt-2 sm:pt-10">
      <h1 className="text-2xl font-semibold tracking-tight">Create your organization</h1>
      <Said text={kept.prompt} attachments={kept.attachments ?? []} />
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <Button disabled={busy} loading={busy} onClick={() => void create()}>Create {name}</Button>
    </div>
  )
}

export function Start({ runtime, viewer, agent, kept }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly agent: string | null; readonly kept: Kept }) {
  const [picked, setPicked] = useState<Vendor | undefined>(undefined)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const stored = loadHomeDraft()
  const promptText = kept.prompt ?? (stored.prompt || undefined)
  const attachments = kept.attachments && kept.attachments.length > 0 ? kept.attachments : stored.attachments
  const effectiveKept: Kept = {
    ...(promptText === undefined ? {} : { prompt: promptText }),
    ...(attachments.length > 0 ? { attachments } : {}),
  }
  const vendor = picked ?? (isVendor(agent) ? agent : named(promptText) ?? "claude")
  const or = vendors[vendor].or
  const homeOrg = viewer.orgs[0]
  const canStartInBrowser = homeOrg !== undefined && (Boolean(promptText?.trim()) || attachments.length > 0)

  const startInBrowser = async () => {
    if (!homeOrg) return
    const text = promptText?.trim() ?? ""
    setStarting(true)
    setError(undefined)
    const fallbackTitle = attachments[0]?.name.replace(/\.[^.]+$/, "") || "New project"
    const name = text ? text.split(/\s+/).slice(0, 4).join(" ") : fallbackTitle
    const id = slugify(name)
    const created = await attempt(runtime, callTool("projects_create", {
      org: homeOrg.id,
      id,
      name,
      source: "prompt",
      prompt: text || `Attached ${attachments.map((item) => item.name).join(", ")}`,
    }))
    if (created.kind === "failed" || created.value.kind === "refused") {
      setStarting(false)
      setError("Could not start the project right now. Try again.")
      return
    }
    const payload = attachments.map(toAttachmentInput)
    const started = await attempt(runtime, callTool("chat_startThread", {
      org: homeOrg.id,
      project: id,
      thread: "root",
      mode: "build",
      ...(text ? { prompt: text, message: text } : {}),
      ...(payload.length > 0 ? { attachments: payload } : {}),
    }))
    setStarting(false)
    if (started.kind === "ok" && started.value.kind === "done") {
      clearHomeDraft()
      navigate(to.chat(homeOrg.id, id), { kept: { sentTurn: { text, attachments } } })
      return
    }
    navigate(to.chat(homeOrg.id, id), { kept: effectiveKept })
  }

  if (homeOrg === undefined) return <FirstOrganization runtime={runtime} viewer={viewer} kept={effectiveKept} />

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
          <Button variant="outline" size="sm" disabled={starting} loading={starting} onClick={() => void startInBrowser()}>
            Start in browser
          </Button>
        </div>
      ) : null}
      {or ? <span className="text-sm text-muted-foreground">{or}</span> : null}
    </div>
  )
}
