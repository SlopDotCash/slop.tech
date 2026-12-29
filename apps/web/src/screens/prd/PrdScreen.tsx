// spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"; spec/prd/index.md, "Story: Follow a link both ways"; spec/prd/index.md, "Story: See whether each rule holds"
import {
  Alert,
  Badge,
  Button,
  Card,
  CodeBlock,
  CopyButton,
  Dialog,
  DialogContent,
  DialogTitle,
  Input,
  EmptyState,
  Label,
  Textarea,
  useToast,
} from "@repo/ui"
import { ModelPicker } from "../../ModelPicker.tsx"
import { BackendOutcomes } from "../BackendOutcomes.tsx"
import { PlanApproval, type ReviewedPlan } from "../PlanApproval.tsx"
import { useDelegation } from "../useDelegation.ts"
import { ApiChecks, ids, type SurplusTier, type InstanceKey, type OrgId, type ProjectId, type ThreadId } from "@vc/kit"
import { Schema } from "effect"
import { type ReactNode, useState } from "react"
import type { Watch } from "../../frames.vibe"
import { DocumentText } from "../../DocumentText.tsx"
import { Link } from "../../Link.tsx"
import { outline, storyIndex } from "../../headings.ts"
import { approvePlan, replyFailureMessage, rootThreadId } from "../../projects.ts"
import { backendStatus, backendWatch, chatOf, closedWithoutMerge, messagesFromThread, planReady, revisionChecks, revisionSource, type Thread } from "../chat/chatFrames.ts"
import { navigate } from "../../location.ts"
import { attempt } from "../../run.ts"
import { may } from "../../shell/may.ts"
import { useFrame, valueOf } from "../../shell/watches.ts"
import { studioThread, to, type Where } from "../../shell/where.ts"
import { launchTool } from "../../transport.vibe"

const RuleState = Schema.Literals(["proved", "tested", "failing", "unchecked"])
const Drift = Schema.Literals(["ok", "prd", "spec", "both"])

const RuleSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  state: RuleState,
  quint: Schema.optional(Schema.String),
})

const StorySchema = Schema.Struct({
  spec: Schema.optional(Schema.NonEmptyString),
  story: Schema.String,
  title: Schema.String,
  body: Schema.optional(Schema.String),
  drift: Drift,
  specVersion: Schema.optional(Schema.Int),
  thread: Schema.optional(Schema.NonEmptyString),
  rules: Schema.Array(RuleSchema),
})

const SectionSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  body: Schema.String,
  version: Schema.optional(Schema.Number),
  stories: Schema.Array(StorySchema),
})

const PrdDetailSchema = Schema.Struct({
  sections: Schema.Array(SectionSchema),
  orphans: Schema.optional(Schema.Array(Schema.Struct({
    id: Schema.String,
    version: Schema.optional(Schema.Int),
    stories: Schema.Array(Schema.Struct({
      story: Schema.String,
      specVersion: Schema.Int,
      title: Schema.optional(Schema.String),
      body: Schema.optional(Schema.String),
    })),
  }))),
})

type RuleRow = Schema.Schema.Type<typeof RuleSchema>
type StoryRow = Schema.Schema.Type<typeof StorySchema>
type SectionRow = Schema.Schema.Type<typeof SectionSchema> & {
  readonly proposal?: ReturnType<typeof outline>[number]
}
type PrdDetail = Schema.Schema.Type<typeof PrdDetailSchema>
type DriftKind = Schema.Schema.Type<typeof Drift>
type RuleKind = Schema.Schema.Type<typeof RuleState>

const prdOf = (org: OrgId, project: ProjectId): Watch<PrdDetail> => ({
  schema: PrdDetailSchema,
  cell: { kind: "project", org, project },
  area: "prd",
  key: "" as InstanceKey,
})

const driftLabel: Readonly<Record<DriftKind, { readonly label: string; readonly variant: "success" | "warning" | "info" | "danger" }>> = {
  ok: { label: "in step", variant: "success" },
  prd: { label: "Story out of date", variant: "warning" },
  spec: { label: "PRD out of date", variant: "info" },
  both: { label: "Story out of date · PRD out of date", variant: "danger" },
}

const ruleVariant: Readonly<Record<RuleKind, "success" | "info" | "danger" | "neutral">> = {
  proved: "success",
  tested: "info",
  failing: "danger",
  unchecked: "neutral",
}

const tally = (rules: ReadonlyArray<RuleRow>): Readonly<Record<RuleKind, number>> => ({
  proved: rules.filter((r) => r.state === "proved").length,
  tested: rules.filter((r) => r.state === "tested").length,
  failing: rules.filter((r) => r.state === "failing").length,
  unchecked: rules.filter((r) => r.state === "unchecked").length,
})

function RuleSummary({ rules }: { readonly rules: ReadonlyArray<RuleRow> }) {
  if (!rules.length) return null
  const counts = tally(rules)
  const label = `${counts.proved} proved, ${counts.tested} tested, ${counts.failing} failing, ${counts.unchecked} unchecked`
  return (
    <span role="img" aria-label={label} className="flex flex-wrap items-center gap-1.5 text-xs">
      {(["failing", "proved", "tested", "unchecked"] as const).filter((k) => counts[k] > 0).map((k) => (
        <Badge key={k} variant={ruleVariant[k]} dot>{counts[k]} {k}</Badge>
      ))}
    </span>
  )
}

function StoryItem({ story, open, href, children }: { readonly story: StoryRow; readonly open: boolean; readonly href: string; readonly children: ReactNode }) {
  const drift = driftLabel[story.drift]
  const [view, setView] = useState<"rules" | "quint">("rules")
  return (
    <article className="flex flex-col gap-3 border-t border-border p-4 first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto font-semibold"><Link to={href} className="text-foreground no-underline hover:underline">{story.title}</Link></h3>
        {story.drift !== "ok" ? <Badge variant={drift.variant}>{drift.label}</Badge> : null}
        {open && story.rules.some((rule) => rule.quint) ? (
          <div className="flex gap-1">
            <Button size="sm" variant={view === "rules" ? "secondary" : "ghost"} aria-pressed={view === "rules"} onClick={() => setView("rules")}>Rules</Button>
            <Button size="sm" variant={view === "quint" ? "secondary" : "ghost"} aria-pressed={view === "quint"} onClick={() => setView("quint")}>Quint</Button>
          </div>
        ) : null}
      </div>
      {story.body ? <p className="text-sm leading-relaxed whitespace-pre-wrap">{story.body}</p> : null}
      {story.rules.length ? <ul aria-label={`Rules of ${story.title}`} className="flex flex-col gap-2">
        {story.rules.map((rule) => (
          <li key={rule.id} className="flex flex-col gap-1">
            <span className="flex items-center gap-2 text-sm">
              <Badge variant={ruleVariant[rule.state]} dot>{rule.state}</Badge>
              {rule.title}
            </span>
            {open && view === "quint" && rule.quint ? <CodeBlock code={rule.quint} language="quint" /> : null}
          </li>
        ))}
      </ul> : <p className="text-sm text-muted-foreground">No rule results</p>}
      {open && story.spec ? <span className="font-mono text-xs break-all text-muted-foreground">spec/{story.spec}/index.md · {story.story}</span> : null}
      {children}
    </article>
  )
}

const planLink = (where: Where, section?: string, story?: string) =>
  to.spine(where.org, where.route.params.project ?? "", "prd", studioThread(where), { section, story })

const sectionKey = (section: SectionRow) =>
  !section.proposal && (section.id.startsWith("plan-") || section.id.startsWith("~")) ? "~" + section.id : section.id

interface Writing {
  readonly section: string
  readonly expectedVersion: number
  readonly target: { readonly kind: "section" } | { readonly kind: "story"; readonly sectionTitle: string; readonly story?: StoryRow }
}

function StaleDraft({ draft, children }: { readonly draft: string; readonly children: string }) {
  return (
    <Alert variant="warn" className="flex flex-wrap items-center justify-between gap-2">
      {children}
      <CopyButton showLabel label="Copy your draft" value={draft} />
    </Alert>
  )
}

function WordingEditor({ where, writing, plan, close }: {
  readonly where: Where
  readonly writing: Writing
  readonly plan?: PrdDetail
  readonly close: () => void
}) {
  const { section, expectedVersion, target } = writing
  const story = target.kind === "story" ? target.story : undefined
  const [title, setTitle] = useState(story?.title ?? "")
  const [body, setBody] = useState(story?.body ?? "")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const { toast } = useToast()
  const current = plan?.sections.find((row) => row.id === section)
  const currentStory = story && current?.stories.find((row) => row.story === story.story)
  const stale = target.kind === "section"
    ? plan?.orphans?.find((row) => row.id === section)?.version !== expectedVersion
    : current?.version !== expectedVersion || (story && currentStory?.specVersion !== story.specVersion)
  const label = target.kind === "section" ? "Section" : "Story"
  const disabled = busy || !!stale || !title.trim() || !body.trim() || (story !== undefined && story.title === title.trim() && story.body === body.trim())
  const save = async () => {
    if (disabled) return
    setBusy(true)
    setError(undefined)
    const input = { org: where.org, project: where.route.params.project, section, expectedVersion, title: title.trim(), body: body.trim() }
    const result = await attempt(where.runtime, story
      ? launchTool(where.viewer.id, "prd_editSpec", { ...input, id: Number(story.story.replace(/^s/, "")), expectedSpecVersion: story.specVersion })
      : launchTool(where.viewer.id, target.kind === "section" ? "prd_writeSection" : "prd_writeStory", input))
    setBusy(false)
    if (result.kind !== "ok" || result.value.kind !== "done") {
      setError(replyFailureMessage(result, `Could not save the ${target.kind}`) ?? "Save unconfirmed")
      return
    }
    close()
    toast({ title: `Saved ${input.title}`, variant: "success" })
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) close() }}>
      <DialogContent className="max-w-xl" onInteractOutside={(event) => event.preventDefault()}>
        <DialogTitle>{target.kind === "section" ? "Write the section" : `${story ? "Edit" : "Write"} a story for “${target.sectionTitle}”`}</DialogTitle>
        <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); void save() }}>
          <Label htmlFor="prd-title">{label} title</Label>
          <Input id="prd-title" required maxLength={160} value={title} disabled={busy} onChange={(event) => setTitle(event.target.value)} />
          <Label htmlFor="prd-body">{label} text</Label>
          <Textarea id="prd-body" required maxLength={12000} className="min-h-48" value={body} disabled={busy} onChange={(event) => setBody(event.target.value)} />
          {currentStory?.thread ? <Alert>Saving this edit will prevent the open Chat thread from updating this story.</Alert> : null}
          {stale ? <StaleDraft draft={`${title}\n\n${body}`}>The saved version changed or is unavailable.</StaleDraft>
            : error ? <Alert variant="destructive">{error}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={close}>Cancel</Button>
            <Button type="submit" disabled={disabled} loading={busy}>Save {target.kind}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

type ProposalStory = ReturnType<typeof outline>[number]["proposals"][number]
const sameChecks = Schema.toEquivalence(Schema.UndefinedOr(ApiChecks))
function BackendChecks({ checks, detail, unlinked, status, children }: { readonly checks?: typeof ApiChecks.Type; readonly status: SectionProps["backend"]; readonly detail: boolean; readonly unlinked?: boolean; readonly children?: ReactNode }) {
  if (!checks?.length) return null
  const { verified, failed } = status
  return (
    <div className="grid min-w-0 gap-1 text-sm">
      <h4 className="font-medium">{verified ? "Backend checks passed" : "Expected backend checks"}</h4>
      <BackendOutcomes checks={checks} detail={detail} unlinked={unlinked} failed={failed} />
      {children}
    </div>
  )
}

function acceptsChange(thread?: Thread) {
  return !closedWithoutMerge(thread) && (!thread?.starterLeft || thread.state === "done")
}

function ProposedSection({ where, section, openStory, current, conversation, checks, backend }: SectionProps) {
  const plan = section.proposal
  if (!plan) return null
  const project = where.route.params.project ?? ""
  const thread = studioThread(where)
  const selected = current ? plan.proposals.find((story) => story.id === openStory) : undefined
  const visible = selected ? [selected] : plan.proposals
  const revision = conversation?.buildState?.sha
  return (
    <>
      {plan.introduction.trim() && !selected ? <DocumentText body={plan.introduction} /> : null}
      {current && openStory && !selected ? <p role="status">This story has changed. Showing the current section.</p> : null}
      {visible.map((story) => {
        const focus = { section: section.id, story: story.id, revision }
        return (
          <article key={story.id} className="flex min-w-0 flex-col gap-2">
            <h3 className="text-lg font-semibold tracking-tight">
              <Link to={planLink(where, section.id, story.id)} className="text-foreground no-underline hover:underline">{story.title}</Link>
            </h3>
            <DocumentText body={story.body} />
            <BackendChecks checks={checks.get(story)} detail={current} status={backend} />
            {current ? (
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                {acceptsChange(conversation) && !conversation?.savedBuild ? <Link to={to.spine(where.org, project, "chat", thread, focus)} kept={{ prompt: `In “${section.title}”, update “${story.title}” and keep the plan and prototype in sync. ` }}>Ask for a change</Link> : null}
                <Link to={to.spine(where.org, project, "design", thread, focus)}>View in Design</Link>
                {revision ? <Link to={to.spine(where.org, project, "build", thread, focus)}>Build checks</Link> : null}
              </div>
            ) : null}
          </article>
        )
      })}
    </>
  )
}

interface SectionProps {
  readonly backend: { readonly verified: boolean; readonly failed: typeof ApiChecks.Type }
  readonly checks: ReadonlyMap<ProposalStory | undefined, typeof ApiChecks.Type>
  readonly where: Where
  readonly section: SectionRow
  readonly current: boolean
  readonly openStory: string | null
  readonly canBuild: boolean
  readonly conversation?: Thread
  readonly tier: SurplusTier
  readonly editing: boolean
  readonly setEditing: (next: boolean) => void
  readonly write: (draft: Writing) => void
}

function SectionCard(props: SectionProps) {
  const { where, section, current, openStory, canBuild, conversation, editing, setEditing } = props
  const { toast } = useToast()
  const [draft, setDraft] = useState(section.body)
  const [base, setBase] = useState(section)
  const [syncStory, setSyncStory] = useState<StoryRow>()
  const [openedPlan, setOpenedPlan] = useState<Thread["buildState"]>()
  const body = section.body
  const changed = editing && (!canBuild || base.version !== section.version || base.body !== body ||
    openedPlan?.requirements !== conversation?.buildState?.requirements || !sameChecks(openedPlan?.apiChecks, conversation?.buildState?.apiChecks) ||
    (syncStory && syncStory.specVersion !== section.stories.find((s) => s.story === syncStory.story)?.specVersion))
  const [busy, setBusy] = useState(false)
  const unchanged = draft.trim() === body.trim()
  const confirmWording = syncStory && unchanged
  const disabled = busy || !canBuild || !!changed || !draft.trim() || (!syncStory && unchanged) || !!conversation?.draftAttachments?.length
  const submit = { type: "submit", loading: busy, disabled } as const
  const answering = conversation?.state === "waiting"
  const projectId = where.route.params.project ?? ""
  const selected = current ? section.stories.find((s) => s.story === openStory) : undefined
  const stories = selected ? [selected] : section.stories
  const allRules = stories.flatMap((s) => s.rules)
  const key = sectionKey(section)
  const delegation = useDelegation(where, setBusy, (request, thread) => {
    if (request.tool !== "prd_sendToAgent" || editing || request.input.section !== section.id ||
        request.focus.section !== key || request.input.expectedVersion !== section.version) return false
    const target = stories.find((story) => story.story === request.focus.story)
    return !!target && target.specVersion === request.input.expectedSpecVersion &&
      (target.drift === "prd" || target.drift === "both") &&
      (target.thread === request.previous || (thread !== undefined && target.thread === thread))
  })
  const outdated = stories.filter((s) => s.drift === "prd" || s.drift === "both").length
  const beginEdit = (story?: StoryRow) => {
    setSyncStory(story)
    setBase(section)
    setDraft(body)
    setOpenedPlan(conversation?.buildState)
    setEditing(true)
  }

  const save = async () => {
    if (disabled) return
    const from = window.location.href
    setBusy(true)
    if (conversation) {
      const message = `Revise the “${section.title}” section of the PRD to read as follows. Keep the other sections and update affected stories and the design.\n\n${draft.trim()}`
      const result = await attempt(where.runtime, launchTool(where.viewer.id, answering ? "chat_answer" : "chat_steer", {
        org: where.org, project: projectId, thread: conversation.id, tier: props.tier,
        expectedPlan: openedPlan?.requirements, expectedChecks: openedPlan?.apiChecks, attachments: [],
        ...(answering ? { answer: message } : { note: message, mode: "plan" }),
      }, ids.make("IdemKey")))
      setBusy(false)
      if (result.kind !== "ok" || result.value.kind !== "done") {
        toast({ title: replyFailureMessage(result, "Could not update the plan") ?? "Update unconfirmed", variant: "danger" })
        return
      }
      setEditing(false)
      if (from === window.location.href) navigate(to.chat(where.org, projectId, studioThread(where)))
      return
    }
    const outcome = await attempt(where.runtime, launchTool(where.viewer.id, syncStory ? "prd_catchUpPrd" : "prd_editPrd", {
      org: where.org, project: projectId, section: section.id, expectedVersion: base.version,
      ...(syncStory ? { id: Number(syncStory.story.replace(/^s/, "")), expectedSpecVersion: syncStory.specVersion } : {}),
      ...(confirmWording ? { confirmWording: true } : { body: draft }),
    }))
    setBusy(false)
    if (outcome.kind === "failed" || outcome.value.kind !== "done") {
      toast({ title: replyFailureMessage(outcome, "Could not save the section") ?? "Save unconfirmed", variant: "danger" })
      return
    }
    setEditing(false)
    toast({ title: `Saved ${section.title}`, variant: "success" })
  }

  const writeStory = (story?: StoryRow) => {
    if (busy || editing || !canBuild || section.version === undefined || (story && story.specVersion === undefined)) return
    props.write({ section: section.id, expectedVersion: section.version, target: { kind: "story", sectionTitle: section.title, story } })
  }

  return (
    <section
      ref={canBuild ? delegation.container : undefined}
      id={`prd-${key}`}
      aria-labelledby={`prd-${key}-title`}
      aria-current={current ? "true" : undefined}
      className="flex min-w-0 flex-col gap-4 border-t border-border py-7 break-words"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`prd-${key}-title`} className="text-2xl font-bold tracking-tight">
          <Link to={planLink(where, key)} className="text-foreground no-underline hover:underline">
            {section.title}
          </Link>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {outdated ? <Badge variant="warning">{outdated > 1 ? `PRD ahead · ${outdated} stories out of date` : "PRD ahead"}</Badge> : null}
          <RuleSummary rules={allRules} />
          {canBuild && !editing ? <Button size="sm" variant="ghost" disabled={busy || !!conversation?.draftAttachments?.length} onClick={() => beginEdit()}>Edit</Button> : null}
        </div>
      </div>

      {editing ? (
        <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void save() }}>
          {syncStory ? <p className="text-sm">Revise this section for “{syncStory.title}” or confirm it already describes the story.</p> : null}
          {changed && !conversation?.savedBuild ? <StaleDraft draft={draft}>This section changed while you were editing.</StaleDraft> : null}
          <Label htmlFor={`prd-edit-${key}`} className="sr-only">{section.title}</Label>
          <Textarea className="min-h-48" id={`prd-edit-${key}`} readOnly={busy} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setEditing(false)}>Cancel</Button>
            {answering ? <Button {...submit} data-story='spec/chat/index.md, "Story: Decide what waits on me"' data-quint="answer">Update plan</Button>
              : conversation ? <Button {...submit} data-story='spec/chat/index.md, "Story: Talk to one chat per project"' data-quint="steer">Update plan</Button>
              : syncStory ? <Button {...submit} data-story='spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"' data-quint="catchUpPrd">{confirmWording ? "Confirm wording" : "Save"}</Button>
              : <Button {...submit} data-story='spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"' data-quint="editPrd">Save</Button>}
          </div>
        </form>
      ) : (
        section.proposal ? <ProposedSection {...props} /> : <p className={body ? "text-sm leading-relaxed whitespace-pre-wrap" : "text-sm text-muted-foreground"}>{body || "Nothing written yet."}</p>
      )}

      {!section.proposal && current && openStory && !selected ? <p role="status">This story has changed. Showing the current section.</p> : null}
      {stories.length > 0 ? (
        <Card className="gap-0 p-0">
          {stories.map((story) => {
            const focus = { section: key, story: story.story }
            const savedThread = ids.parse("ThreadId", story.thread)
            const actionable = canBuild && !editing && /^s?\d+$/.test(story.story) && Number.isSafeInteger(Number(story.story.replace(/^s/, "")))
            const versioned = section.version !== undefined && story.specVersion !== undefined
            return (
              <StoryItem key={`${story.spec ?? ""}:${story.story}`} story={story} open={current} href={planLink(where, key, story.story)}>
                {actionable && (versioned || story.drift !== "ok") ? (
                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    {versioned ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => writeStory(story)}>Edit story</Button> : null}
                    {story.drift === "prd" || story.drift === "both" ? (
                      <>
                        {savedThread ? <Link data-story='spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"'
                          to={to.spine(where.org, projectId, "chat", savedThread, focus)}>Open thread</Link> : null}
                        <Button size="sm" title={story.thread ? "Only the new request will be able to update this story" : "Send to an agent"}
                          data-story='spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"' data-quint="sendToAgent"
                          disabled={busy} onClick={() => void delegation.send({
                            tool: "prd_sendToAgent", previous: story.thread, focus,
                            input: { section: section.id, id: Number(story.story.replace(/^s/, "")), expectedVersion: section.version, expectedSpecVersion: story.specVersion },
                          })}>{story.thread ? "Replace request" : "Update story"}</Button>
                      </>
                    ) : null}
                    {(story.drift === "spec" || story.drift === "both") && versioned ? (
                      <Button size="sm" variant="outline" title="Add to the PRD" disabled={busy} onClick={() => beginEdit(story)}>Add to PRD</Button>
                    ) : null}
                  </div>
                ) : null}
              </StoryItem>
            )
          })}
        </Card>
      ) : null}
      {!section.proposal && !editing && (!stories.length || (canBuild && section.version !== undefined)) ? (
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          {!stories.length ? "No story yet" : null}
          {canBuild && section.version !== undefined ? (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => writeStory()}>{stories.length ? "Add story" : "Write the story"}</Button>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

export function PrdScreen({ where }: { readonly where: Where }) {
  return <PlanDocument key={JSON.stringify([where.org, where.route.params.project, studioThread(where)])} where={where} />
}

function PlanDocument({ where }: { readonly where: Where }) {
  const projectId = (where.route.params.project ?? "") as ProjectId
  const canBuild = may(where.orgFrame?.role, "build")
  const live = useFrame(where.runtime, projectId ? prdOf(where.org, projectId) : undefined, "missing")
  const thread = studioThread(where)
  const threadId = ids.parse("ThreadId", thread) ?? (ids.parse("ProjectId", projectId) ? rootThreadId(projectId) : "main" as ThreadId)
  const chat = useFrame(where.runtime, canBuild && projectId ? chatOf(where.org, projectId, threadId) : undefined, "missing")
  const active = valueOf(chat)?.threads.find((item) => !thread || item.id === thread)
  const head = useFrame(where.runtime, canBuild ? backendWatch(where.org, projectId, threadId, active) : undefined, "missing")
  const revision = useFrame(where.runtime, canBuild && active?.merged ? revisionChecks(where.org, projectId, revisionSource(active, threadId, undefined)) : undefined, "missing")
  const backend = backendStatus(active, chat, head, revision)
  const [selection, setSelection] = useState<{ thread: string; tier: SurplusTier }>()
  const tier = selection?.thread === threadId ? selection.tier : (active && messagesFromThread(active).findLast((msg) => msg.from === "user")?.tier) ?? "Normal"
  const [filter, setFilter] = useState("")
  const plan = valueOf(live)
  const linked = plan?.sections ?? []
  const orphans = plan?.orphans ?? []
  const document = active?.buildState?.requirements ?? (active && messagesFromThread(active).find((msg) => msg.from === "user")?.text)
  const proposals = document && (active?.buildState?.requirements || !linked.length) ? outline(document) : []
  const storyFor = storyIndex(proposals)
  const checks = Map.groupBy(active?.buildState?.apiChecks ?? [], (check) => storyFor(check.story)?.story)
  const sections: SectionRow[] = [
    ...proposals.map((proposal) => ({ id: proposal.id, title: proposal.title, body: proposal.body.trim(), stories: [], proposal })),
    ...linked,
  ]
  const current = where.route.params.section
  const focused = sections.find((s) => sectionKey(s) === current) ?? sections.find((s) => s.id === current)
  const openStory = focused ? where.route.query.get("story") : null
  const query = filter.trim().toLowerCase()
  const matches = sections.filter((s) => [s.title, s.body, ...s.stories.flatMap((story) => [story.title, story.body ?? ""])].some((value) => value.toLowerCase().includes(query)))
  const chatUrl = to.chat(where.org, projectId, thread)
  const { toast } = useToast()
  const [starting, setStarting] = useState(false)
  const [editing, setEditing] = useState<SectionRow>()
  const [writing, setWriting] = useState<Writing>()
  const locked = starting || !!editing || !!writing
  const editingKey = editing && sectionKey(editing)
  const visible = focused ? [focused] : sections
  const savedProposal = active?.savedBuild && (editing?.proposal || visible.some((section) => section.proposal))
    ? to.chat(where.org, projectId, active.id) : undefined
  const removed = editing && !visible.some((section) => sectionKey(section) === editingKey)
  const continueThread = canBuild && active?.starterLeft && active.state !== "done" && active.workerGoal === undefined
    ? to.chat(where.org, projectId, active.id) : undefined
  const ready = canBuild && active && planReady(active)
  const designUrl = to.spine(where.org, projectId, "design", thread, {
    section: focused && sectionKey(focused), story: openStory ?? undefined, revision: ready ? undefined : active?.buildState?.sha,
  })
  const build = async (reviewed: ReviewedPlan) => {
    if (!ready || !active || locked) return
    if (active.draftAttachments?.length) {
      toast({ title: "Send or remove your files in Chat before starting a build.", variant: "danger" })
      return
    }
    setStarting(true)
    const from = window.location.href
    const failure = await approvePlan(where.runtime, where.viewer.id, { org: where.org, project: projectId, tier, ...reviewed })
    setStarting(false)
    if (failure) toast({ title: failure, variant: "danger" })
    else if (from === window.location.href) navigate(chatUrl)
  }


  if (!sections.length && !orphans.length && !editing && !writing) {
    if (live.kind === "waiting" || (canBuild && chat.kind === "waiting")) return <EmptyState title="Loading the PRD" />
    if (live.kind === "failed" && live.trouble !== "missing") return <EmptyState title="Could not load the PRD" />
    if (!canBuild) return <EmptyState title="No requirements yet" />
    return <EmptyState title="No requirements yet"><Link to={chatUrl}>Describe the app in Chat</Link></EmptyState>
  }

  return (
    <div className="mx-auto grid w-full max-w-5xl items-start gap-7 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-14">
      <nav aria-label="PRD sections" className="grid gap-2 lg:sticky lg:top-0 lg:max-h-[75dvh] lg:overflow-y-auto">
        <Link to={planLink(where)} aria-current={!current ? "page" : undefined} className="py-2 font-bold tracking-tight no-underline aria-[current=page]:text-primary">Full PRD</Link>
        {sections.length > 5 ? <Input type="search" aria-label="Find a section" placeholder="Find a section" value={filter} onChange={(event) => setFilter(event.target.value)} /> : null}
        <div className="grid max-h-40 grid-cols-2 gap-1 overflow-y-auto sm:grid-cols-3 lg:max-h-none lg:grid-cols-1">
          {matches.map((section) => (
            <Link key={sectionKey(section)} to={planLink(where, sectionKey(section))} aria-current={section === focused ? "page" : undefined} className="rounded-md px-2 py-2 text-sm break-words text-muted-foreground no-underline hover:bg-muted aria-[current=page]:bg-accent aria-[current=page]:text-foreground">
              {section.title}
            </Link>
          ))}
          {query && !matches.length ? <span className="text-sm text-muted-foreground">No sections match</span> : null}
        </div>
      </nav>
      <article className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6">
          <h2 className="text-3xl font-bold tracking-tight">Product requirements</h2>
          <div className="flex flex-wrap items-center gap-2">
            {!locked && !openStory && canBuild && !savedProposal && acceptsChange(active) ? <Button asChild variant="outline" size="sm"><Link to={chatUrl} kept={focused ? { prompt: `Update “${focused.title}” in the plan and prototype. ` } : undefined}>Ask for a change</Link></Button> : null}
            {ready ? <ModelPicker runtime={where.runtime} tier={tier} side="bottom" disabled={locked} onChange={(tier) => setSelection({ thread: threadId, tier })} /> : null}
            {ready && active ? <PlanApproval active={active} disabled={locked} onApprove={(reviewed) => void build(reviewed)} />
              : continueThread ? <Button asChild size="sm"><Link to={continueThread}>Continue in Chat</Link></Button>
              : !locked && canBuild && !openStory ? <Button asChild size="sm"><Link to={designUrl}>View design</Link></Button> : null}
          </div>
        </div>
        {savedProposal ? (
          <Alert className="mb-4">
            {editing?.proposal ? "Copy your draft before leaving this page. " : null}
            <Link to={savedProposal}>Review the saved build in Chat</Link> before changing the proposed plan.
          </Alert>
        ) : null}
        {active?.draftAttachments?.length && visible.some((section) => section.proposal) ? (
          <Alert className="mb-4">Send or remove your files in <Link to={chatUrl}>Chat</Link> before editing or approving the plan.</Alert>
        ) : null}
        {current && !focused ? <p className="mb-4 text-muted-foreground">That section has moved. Showing the full PRD.</p> : null}
        {writing ? (
          <WordingEditor where={where} writing={writing} plan={canBuild && live.kind === "value" && !live.refreshing ? plan : undefined} close={() => setWriting(undefined)} />
        ) : null}
        {(editing && removed ? [editing, ...visible] : visible).map((section) => {
          const conversation = section.proposal ? active : undefined
          const key = sectionKey(section)
          return (
            <SectionCard
              key={key}
              checks={checks}
              backend={backend}
              where={where}
              section={section}
              current={section === focused}
              openStory={openStory}
              editing={editingKey === key}
              setEditing={(next) => setEditing(next ? section : undefined)}
              write={setWriting}
              canBuild={canBuild && !removed && (!editing || editingKey === key) && !starting && !writing && (!section.proposal || !!conversation?.buildState?.requirements) && !conversation?.starterLeft && !conversation?.savedBuild && conversation?.state !== "done" && conversation?.state !== "working"}
              conversation={conversation}
              tier={tier}
            />
          )
        })}
        {!focused ? (
          <BackendChecks checks={checks.get(undefined)} detail unlinked status={backend}>
            {!locked && active?.buildState?.sha ? <Link className="w-fit" to={to.spine(where.org, projectId, "build", active.id, { revision: active.buildState.sha })}>Build checks</Link> : null}
          </BackendChecks>
        ) : null}
        {!focused && orphans.length > 0 ? (
          <section aria-labelledby="unlinked-stories" className="grid gap-4 border-t border-border py-7">
            <h2 id="unlinked-stories" className="text-2xl font-bold tracking-tight">Stories with no PRD section</h2>
            {orphans.map(({ id, version, stories }) => (
              <Card key={id} className="items-start">
                <ul className="grid gap-3">
                  {stories.map(({ story, specVersion, title, body }) => (
                    <li key={story} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 break-words">
                      <span className="font-semibold">{title || `Story ${story}`}</span>
                      <span className="text-sm text-muted-foreground">Former section {id} · Version {specVersion}</span>
                      {body ? <p className="w-full text-sm whitespace-pre-wrap">{body}</p> : null}
                    </li>
                  ))}
                </ul>
                {canBuild && version !== undefined ? (
                  <Button size="sm" variant="outline" disabled={locked} onClick={() => setWriting({ section: id, expectedVersion: version, target: { kind: "section" } })}>Write the section</Button>
                ) : null}
              </Card>
            ))}
          </section>
        ) : null}
      </article>
    </div>
  )
}
