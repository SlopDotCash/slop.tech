// spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"; spec/prd/index.md, "Story: Follow a link both ways"; spec/prd/index.md, "Story: See whether each rule holds"
import {
  Alert,
  Badge,
  Button,
  Card,
  CodeBlock,
  Input,
  EmptyState,
  Label,
  Textarea,
  useToast,
} from "@repo/ui"
import { ModelPicker } from "../../ModelPicker.tsx"
import { ApiChecks, ids, type SurplusTier, type InstanceKey, type OrgId, type ProjectId, type ThreadId } from "@vc/kit"
import { Schema } from "effect"
import { type ReactNode, useState } from "react"
import type { Watch } from "../../frames.vibe"
import { DocumentText } from "../../DocumentText.tsx"
import { Link } from "../../Link.tsx"
import { outline, storyIndex } from "../../headings.ts"
import { approvePlan, replyFailureMessage, rootThreadId } from "../../projects.ts"
import { backendVerified, chatOf, checksOf, currentChecks, failedOutcomes, followsBranch, messagesFromThread, planReady, type Thread } from "../chat/chatFrames.ts"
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
  spec: Schema.String,
  story: Schema.String,
  title: Schema.String,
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
    stories: Schema.Array(Schema.Struct({ story: Schema.String, specVersion: Schema.Int })),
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
  prd: { label: "PRD ahead", variant: "warning" },
  spec: { label: "spec ahead", variant: "info" },
  both: { label: "both", variant: "danger" },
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
      {open ? <span className="font-mono text-xs break-all text-muted-foreground">spec/{story.spec}/index.md · {story.story}</span> : null}
      {children}
    </article>
  )
}

const planLink = (where: Where, section?: string, story?: string) =>
  to.spine(where.org, where.route.params.project ?? "", "prd", studioThread(where), { section, story })

type ProposalStory = ReturnType<typeof outline>[number]["proposals"][number]
const sameChecks = Schema.toEquivalence(Schema.UndefinedOr(ApiChecks))
const refused: Readonly<Partial<Record<number, string>>> = {
  400: "Invalid request rejected", 401: "Sign-in required", 403: "Access denied", 404: "Not found",
  409: "Conflict rejected", 422: "Invalid data rejected", 429: "Rate limit enforced",
}
const allowed = { GET: "Read succeeds", POST: "Request accepted", PUT: "Save succeeds", PATCH: "Update succeeds", DELETE: "Delete succeeds" }

function BackendChecks({ checks, detail, unlinked, status }: { readonly checks?: typeof ApiChecks.Type; readonly status: SectionProps["backend"]; readonly detail: boolean; readonly unlinked?: boolean }) {
  if (!checks?.length) return null
  const { verified, failed } = status
  const outcomes = Map.groupBy(checks, ({ story, method, path, status }) => JSON.stringify([story, method, path, status]))
  return (
    <div className="grid min-w-0 gap-1 text-sm">
      <h4 className="font-medium">{verified ? "Backend checks passed" : "Expected backend checks"}</h4>
      <ul className="grid gap-1 text-muted-foreground">
        {Array.from(outcomes, ([key, rows]) => {
          const [first] = rows
          if (!first) return null
          const { story, method, path, status } = first
          const missed = failed.filter(check => rows.includes(check)).length
          return <li key={key} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 break-words">
            {unlinked ? <span className="text-foreground">{story}</span> : null}
            <span>{status >= 400 ? refused[status] ?? "Request rejected" : allowed[method]}</span>
            {rows.length > 1 ? <span>×{rows.length}</span> : null}
            {detail ? <code className="break-all text-xs">{method} {path} · {status}</code> : null}
            {missed ? <span className="font-medium text-destructive">Needs attention{rows.length > 1 ? ` (${missed} of ${rows.length})` : ""}</span> : null}
          </li>
        })}
      </ul>
    </div>
  )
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
                {!conversation?.savedBuild ? <Link to={to.spine(where.org, project, "chat", thread, focus)} kept={{ prompt: `In “${section.title}”, update “${story.title}” and keep the plan and prototype in sync. ` }}>Ask for a change</Link> : null}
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
  const confirmWording = syncStory && draft.trim() === body.trim()
  const [busy, setBusy] = useState(false)
  const projectId = where.route.params.project ?? ""
  const selected = current ? section.stories.find((s) => s.story === openStory) : undefined
  const stories = selected ? [selected] : section.stories
  const allRules = stories.flatMap((s) => s.rules)
  const beginEdit = (story?: StoryRow) => {
    setSyncStory(story)
    setBase(section)
    setDraft(body)
    setOpenedPlan(conversation?.buildState)
    setEditing(true)
  }

  const save = async () => {
    if (busy || changed || !canBuild || !draft.trim() || conversation?.draftAttachments?.length) return
    const from = window.location.href
    setBusy(true)
    if (conversation) {
      const message = `Revise the “${section.title}” section of the PRD to read as follows. Keep the other sections and update affected stories and the design.\n\n${draft.trim()}`
      const answering = conversation.state === "waiting"
      const result = await attempt(where.runtime, launchTool(where.viewer.id, answering ? "chat_answer" : "chat_steer", {
        org: where.org, project: projectId, thread: conversation.id, tier: props.tier,
        expectedPlan: openedPlan?.requirements, expectedChecks: openedPlan?.apiChecks, attachments: [],
        ...(answering ? { answer: message } : { note: message, mode: conversation.mode ?? "build" }),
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

  const writeStory = async (story?: StoryRow) => {
    if (busy || editing || !canBuild) return
    const from = window.location.href
    setBusy(true)
    const target = { org: where.org, project: projectId, section: section.id }
    const outcome = await attempt(where.runtime, story
      ? launchTool(where.viewer.id, "prd_sendToAgent", { ...target, id: Number(story.story.replace(/^s/, "")), expectedVersion: section.version })
      : launchTool(where.viewer.id, "prd_writeStory", { ...target, id: 1 }))
    setBusy(false)
    if (outcome.kind === "failed" || outcome.value.kind !== "done") {
      toast({ title: replyFailureMessage(outcome, "Could not start a thread") ?? "Thread not confirmed", variant: "danger" })
      return
    }
    const value = outcome.value.value
    const thread = typeof value === "object" && value !== null && "thread" in value && typeof value.thread === "string" ? value.thread : undefined
    if (from !== window.location.href) return
    if (thread) navigate(to.spine(where.org, projectId, "chat", thread, { section: section.id, story: story?.story }))
    else toast({ title: `Linked a story to ${section.title}`, variant: "success" })
  }

  return (
    <section
      id={`prd-${section.id}`}
      aria-labelledby={`prd-${section.id}-title`}
      aria-current={current ? "true" : undefined}
      className="flex min-w-0 flex-col gap-4 border-t border-border py-7 break-words"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`prd-${section.id}-title`} className="text-2xl font-bold tracking-tight">
          <Link to={planLink(where, section.id)} className="text-foreground no-underline hover:underline">
            {section.title}
          </Link>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <RuleSummary rules={allRules} />
          {canBuild && !editing ? <Button size="sm" variant="ghost" disabled={busy || !!conversation?.draftAttachments?.length} onClick={() => beginEdit()}>Edit</Button> : null}
        </div>
      </div>

      {editing ? (
        <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void save() }}>
          {syncStory ? <p className="text-sm">Revise this section for “{syncStory.title}” or confirm it already describes the story.</p> : null}
          {changed && !conversation?.savedBuild ? <Alert variant="warn">This section changed while you were editing. Copy your draft before reopening it.</Alert> : null}
          <Label htmlFor={`prd-edit-${section.id}`} className="sr-only">{section.title}</Label>
          <Textarea className="min-h-48" id={`prd-edit-${section.id}`} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setEditing(false)}>Cancel</Button>
            <Button type="submit" disabled={busy || !canBuild || !draft.trim() || changed || !!conversation?.draftAttachments?.length} loading={busy}>{conversation ? "Update plan" : confirmWording ? "Confirm wording" : "Save"}</Button>
          </div>
        </form>
      ) : (
        section.proposal ? <ProposedSection {...props} /> : <p className={body ? "text-sm leading-relaxed whitespace-pre-wrap" : "text-sm text-muted-foreground"}>{body || "Nothing written yet."}</p>
      )}

      {!section.proposal && current && openStory && !selected ? <p role="status">This story has changed. Showing the current section.</p> : null}
      {!section.proposal && !section.stories.length && canBuild && !editing ? (
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          No story yet
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void writeStory()}>Write the story</Button>
        </div>
      ) : null}

      {stories.length > 0 ? (
        <Card className="gap-0 p-0">
          {stories.map((story) => {
            const focus = { section: section.id, story: story.story }
            const actionable = canBuild && !editing && /^s?\d+$/.test(story.story) && Number.isSafeInteger(Number(story.story.replace(/^s/, "")))
            return (
              <StoryItem key={`${story.spec}:${story.story}`} story={story} open={current} href={planLink(where, section.id, story.story)}>
                {story.drift !== "ok" && actionable ? (
                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    {story.thread ? <Link to={to.spine(where.org, projectId, "chat", story.thread, focus)}>Open thread</Link>
                      : story.drift !== "spec" ? <Button size="sm" disabled={busy} onClick={() => void writeStory(story)}>Update story</Button> : null}
                    {story.drift !== "prd" && story.specVersion !== undefined && section.version !== undefined ? (
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => beginEdit(story)}>Add to PRD</Button>
                    ) : null}
                  </div>
                ) : null}
              </StoryItem>
            )
          })}
        </Card>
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
  const watching = (active?.checksFailed || active?.checksPassed) && active.buildState?.apiChecks && followsBranch(active)
  const head = useFrame(where.runtime, watching ? checksOf(where.org, projectId, threadId, active, true) : undefined, "missing")
  const backend = {
    failed: !watching || (chat.kind === "value" && !chat.refreshing && head.kind === "value" && !head.refreshing && currentChecks(active, head.value, undefined)?.result === "Failed")
      ? failedOutcomes(active) : [],
    verified: chat.kind === "value" && !chat.refreshing && head.kind === "value" && !head.refreshing && backendVerified(active, head.value),
  }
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
  const focused = sections.find((s) => s.id === current)
  const openStory = focused ? where.route.query.get("story") : null
  const query = filter.trim().toLowerCase()
  const matches = sections.filter((s) => [s.title, s.body, ...s.stories.map((story) => story.title)].some((value) => value.toLowerCase().includes(query)))
  const chatUrl = to.chat(where.org, projectId, thread)
  const { toast } = useToast()
  const [starting, setStarting] = useState(false)
  const [editing, setEditing] = useState<SectionRow>()
  const visible = focused ? [focused] : sections
  const savedProposal = active?.savedBuild && (editing?.proposal || visible.some((section) => section.proposal))
    ? to.chat(where.org, projectId, active.id) : undefined
  const removed = editing && !visible.some((section) => section.id === editing.id)
  const ready = canBuild && active && planReady(active)
  const designUrl = to.spine(where.org, projectId, "design", thread, {
    section: focused?.id, story: openStory ?? undefined, revision: ready ? undefined : active?.buildState?.sha,
  })
  const build = async () => {
    if (!ready || !active || starting || editing) return
    if (active.draftAttachments?.length) {
      toast({ title: "Send or remove your files in Chat before starting a build.", variant: "danger" })
      return
    }
    setStarting(true)
    const from = window.location.href
    const failure = await approvePlan(where.runtime, where.viewer.id, { org: where.org, project: projectId, thread: active.id, tier, expectedPlan: active.buildState?.requirements, expectedChecks: active.buildState?.apiChecks })
    setStarting(false)
    if (failure) toast({ title: failure, variant: "danger" })
    else if (from === window.location.href) navigate(chatUrl)
  }


  if (!sections.length && !orphans.length && !editing) {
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
            <Link key={section.id} to={planLink(where, section.id)} aria-current={section.id === current ? "page" : undefined} className="rounded-md px-2 py-2 text-sm break-words text-muted-foreground no-underline hover:bg-muted aria-[current=page]:bg-accent aria-[current=page]:text-foreground">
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
            {!openStory && canBuild && !savedProposal ? <Button asChild variant="outline" size="sm"><Link to={chatUrl} kept={focused ? { prompt: `Update “${focused.title}” in the plan and prototype. ` } : undefined}>Ask for a change</Link></Button> : null}
            {ready ? <ModelPicker runtime={where.runtime} tier={tier} side="bottom" disabled={starting || !!editing} onChange={(tier) => setSelection({ thread: threadId, tier })} /> : null}
            {ready ? <Button size="sm" disabled={starting || !!editing} onClick={() => void build()}>Approve plan & build</Button>
              : !openStory ? <Button asChild size="sm"><Link to={designUrl}>View design</Link></Button> : null}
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
        {(editing && removed ? [editing, ...visible] : visible).map((section) => {
          const conversation = section.proposal ? active : undefined
          return (
            <SectionCard
              key={section.id}
              checks={checks}
              backend={backend}
              where={where}
              section={section}
              current={section === focused}
              openStory={openStory}
              editing={editing?.id === section.id}
              setEditing={(next) => setEditing(next ? section : undefined)}
              canBuild={canBuild && !removed && (!editing || editing?.id === section.id) && !starting && (!section.proposal || !!conversation?.buildState?.requirements) && !conversation?.savedBuild && conversation?.state !== "done" && conversation?.state !== "working"}
              conversation={conversation}
              tier={tier}
            />
          )
        })}
        {!focused ? <BackendChecks checks={checks.get(undefined)} detail unlinked status={backend} /> : null}
        {!focused && orphans.length > 0 ? (
          <section aria-labelledby="unlinked-stories" className="grid gap-4 border-t border-border py-7">
            <h2 id="unlinked-stories" className="text-2xl font-bold tracking-tight">Stories with no PRD section</h2>
            <ul className="grid gap-3">
              {orphans.flatMap(({ id, stories }) => stories.map(({ story, specVersion }) => (
                <li key={`${id}:${story}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 break-words">
                  <span className="font-semibold">Story {story}</span>
                  <span className="text-sm text-muted-foreground">Former section {id} · Version {specVersion}</span>
                </li>
              )))}
            </ul>
          </section>
        ) : null}
      </article>
    </div>
  )
}
