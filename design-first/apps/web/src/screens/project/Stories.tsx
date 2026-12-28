// spec/web/index.md, "Story: Write the stories and link them to the design"; spec/web/index.md, "One story at a time is written as a draft of its title, sentence and steps, and a draft with changes is not set aside for another"; spec/web/index.md, "A step lights the parts linked to it, and each part it lights names that step when picked"; spec/web/index.md, "Save and update design, with Save only beside it, is what a draft offers when a step it keeps is new or has no part, or its story is already ahead of the design"; spec/web/index.md, "Story: Send from the workspace"; spec/web/index.md, "A draft with changes is left only by Save only, by Save and update design once its change lands, by setting it aside, or by opening another project"; spec/web/index.md, "A draft saves what the design still holds, and as new what went while it was open"; spec/design/index.md, "Story: Write a story by hand"; spec/web/index.md, "With Advanced mode off, no advanced detail is shown, from a menu or from an address typed by hand"; spec/web/index.md, "With Advanced mode on, each story shows the rules its app's build wrote for it, each with its state and, on request, its formal model, and before any are written says so"
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, EmptyState, Input, Label } from "@repo/ui"
import { type FormEvent, type ReactNode, useState } from "react"
import type { Account } from "../../../gen/billing.effect.vibe"
import { weightOf } from "../../../gen/billing__prices.ts"
import type { Builds } from "../../../gen/builds.ts"
import type { Conversation } from "../../../gen/chat.ts"
import type { Story } from "../../../gen/design.effect.vibe"
import type { Size } from "../../../gen/models__sizes.ts"
import { type Draft, type Event, keptLinks, keptStory, litBy, offerOf, offTrack, savesAhead, screenOfStep, sizeFor, storyRulesOn } from "../../../gen/web.effect.vibe"
import { useMachine } from "../../../gen/web.react.ts"
import { sendStory, updateStory } from "../../chat.vibe"
import { deleteStory, leadsOf, moveStory, saveDraft, type Shown } from "../../design.vibe"
import { Icon } from "../../Icon.tsx"
import { navigate } from "../../location.ts"
import { to } from "../../routes.ts"
import { acted, type Place, sent } from "./acting.tsx"
import { StoryRules } from "./App.tsx"
import { litDocument } from "./bridge.ts"
import { capital, elementIn, endedSaid, offerSaid, partName, usesSaid } from "./words.ts"

interface StoriesProps {
  readonly place: Place
  readonly shown: Shown
  readonly talk: Conversation | undefined
  readonly account: Account | undefined
  readonly canEdit: boolean
  readonly builds: Builds | undefined
  readonly rulesFailed: ReactNode
}

interface Cost {
  readonly size: Size
  readonly said: string
  readonly sendable: boolean
  readonly why: string | undefined
}

const updating = (talk: Conversation | undefined, story: number) =>
  talk !== undefined && [...(talk.busy ? [talk.current] : []), ...talk.queue].some((t) => t.cause !== "Message" && t.story === story)

type Send = ReturnType<typeof useMachine>["send"]

const firstLinked = (shown: Shown) => shown.view.doc.stories.flatMap((s) => s.steps).find((p) => litBy(shown.view.doc, p.id).length > 0)?.id ?? 0

export function StoriesPane({ place, shown, talk, account, canEdit, builds, rulesFailed }: StoriesProps) {
  const { state, send, can } = useMachine(place.runtime)
  const size = sizeFor(account?.plan ?? "Free", state?.modelSize ?? "Normal")
  const offer = account === undefined ? undefined : offerOf(account, size)
  const why = offer === undefined || account === undefined ? undefined : offerSaid(offer, account, size)
  const cost: Cost = { size, said: "actual usage", sendable: offer === "SendIt" && talk !== undefined && (state?.asking ?? "NotAsking") === "NotAsking", why }
  const [pointed, setPointed] = useState(0)
  const { doc } = shown.view
  const leads = leadsOf(doc, shown.screens)
  const draft = canEdit && state?.drafting ? state.draft : undefined
  const rules = storyRulesOn(state?.gate ?? "Unread", "StoriesPage")
  const loose = draft !== undefined && !doc.stories.some((s) => s.id === draft.story)
  const cards = loose ? [...doc.stories, undefined] : doc.stories
  const open = (event: Event) => {
    if (can(event)) void send(event)
    else place.toast({ id: "design", title: state !== undefined && (state.draft.sending !== 0 || state.asking === "AskingStory") ? "The story you saved is still updating the design. Wait for it to land." : "Save or set aside the story you are writing first" })
  }
  const showStep = (step: number) => {
    const screen = screenOfStep(doc, step)
    if (screen === 0) return
    void send({ type: "showStep", stepId: step, screen })
    navigate(to.tab(place.project, "design"))
  }
  const peek = pointed !== 0 && litBy(doc, pointed).length > 0 ? pointed : firstLinked(shown)
  const editor = state === undefined || draft === undefined ? null : <Editor key={`draft-${state.draftNumber}`} place={place} shown={shown} talk={talk} draft={draft} draftNumber={state.draftNumber} cost={cost} asking={state.asking === "AskingStory"} waiting={state.waiting} send={send} />

  if (doc.stories.length === 0 && draft === undefined) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState title={canEdit ? "No stories yet. Say what your app is for in the chat, or write the first one here." : "No stories yet"}>
          {canEdit ? <Button onClick={() => open({ type: "newStory" })}><Icon name="plus" />New story</Button> : null}
        </EmptyState>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <div className="min-h-0 flex-1 overflow-y-auto p-3 md:p-6">
        <div className="mx-auto flex max-w-2xl flex-col gap-3">
          {rules ? rulesFailed : null}
          {cards.map((story, at) =>
            story === undefined || draft?.story === story.id ? editor : (
              <StoryCard
                key={story.id}
                place={place}
                shown={shown}
                story={story}
                at={at}
                canEdit={canEdit}
                cost={cost}
                updating={updating(talk, story.id)}
                rules={rules}
                builds={builds}
                lost={canEdit && offTrack(doc, leads, story)}
                pointed={peek}
                onPoint={setPointed}
                onOpen={showStep}
                onEdit={() => open({ type: "editStory", story })}
              />
            ),
          )}
          {canEdit && !loose ? (
            <Button variant="ghost" className="self-start" onClick={() => open({ type: "newStory" })}><Icon name="plus" />New story</Button>
          ) : null}
        </div>
      </div>
      {peek === 0 ? null : <Peek shown={shown} step={peek} onOpen={showStep} />}
    </div>
  )
}

interface CardProps {
  readonly place: Place
  readonly shown: Shown
  readonly story: Story
  readonly at: number
  readonly canEdit: boolean
  readonly cost: Cost
  readonly updating: boolean
  readonly rules: boolean
  readonly builds: Builds | undefined
  readonly lost: boolean
  readonly pointed: number
  readonly onPoint: (step: number) => void
  readonly onOpen: (step: number) => void
  readonly onEdit: () => void
}

function focusLinkedStory(element: HTMLElement | null) {
  element?.focus()
}

function StoryCard({ place, shown, story, at, canEdit, cost, updating, rules, builds, lost, pointed, onPoint, onOpen, onEdit }: CardProps) {
  const { doc } = shown.view
  const said = (after: Shown) => capital(after.view.undo?.note ?? "Changed the stories")
  return (
    <article
      id={`story-${story.id}`}
      tabIndex={-1}
      ref={window.location.hash === `#story-${story.id}` ? focusLinkedStory : undefined}
      aria-label={story.title}
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <header className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-base font-semibold tracking-tight">{story.title}</h2>
          {story.purpose === "" ? null : <p className="text-sm text-muted-foreground">{story.purpose}</p>}
        </div>
        {canEdit ? (
          <div className="flex shrink-0 items-center">
            <Button size="sm" variant="ghost" aria-label={`Edit ${story.title}`} onClick={onEdit}><Icon name="pencil" />Edit</Button>
            <DropdownMenu>
              <DropdownMenuTrigger aria-label={`${story.title}, more`} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted"><Icon name="more" /></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {at > 0 ? <DropdownMenuItem onSelect={() => void acted(place, moveStory(place.org, place.project, at, at - 1), said)}>Move up</DropdownMenuItem> : null}
                {at < doc.stories.length - 1 ? <DropdownMenuItem onSelect={() => void acted(place, moveStory(place.org, place.project, at, at + 1), said)}>Move down</DropdownMenuItem> : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => void acted(place, deleteStory(place.org, place.project, story.id), said)}>Delete</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </header>
      {story.steps.length === 0 ? <p className="text-sm text-muted-foreground">No steps yet</p> : (
        <ol aria-label={`Steps of ${story.title}`} className="flex flex-col gap-0.5">
          {story.steps.map((p, n) => {
            const screen = doc.screens.find((s) => s.id === screenOfStep(doc, p.id))
            const number = <span aria-hidden className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs tabular-nums">{n + 1}</span>
            return (
              <li key={p.id}>
                {screen === undefined ? (
                  <span className="flex items-center gap-2 px-2 py-1.5 text-sm">
                    {number}
                    <span className="min-w-0 flex-1">{p.text}</span>
                    <span className="shrink-0 text-xs text-warn">Not in the design yet</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    aria-current={pointed === p.id ? "true" : undefined}
                    onPointerEnter={() => onPoint(p.id)}
                    onFocus={() => onPoint(p.id)}
                    onClick={() => onOpen(p.id)}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted aria-[current=true]:bg-muted"
                  >
                    {number}
                    <span className="min-w-0 flex-1">{p.text}</span>
                    <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground"><span className="sr-only">, on the screen </span>{screen.name}<Icon name="arrow" className="size-3.5" /></span>
                  </button>
                )}
              </li>
            )
          })}
        </ol>
      )}
      {updating ? <Flag>Updating the design</Flag> : story.behind ? (
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Flag>Design not updated yet</Flag>
            {canEdit ? <Button size="sm" variant="outline" disabled={!cost.sendable} onClick={() => void sent(place, updateStory(place.org, place.project, cost.size, story.id))}>{`Update design · ${cost.said}`}</Button> : null}
          </div>
          {canEdit ? <CostWhy cost={cost} /> : null}
        </div>
      ) : null}
      {lost ? <Flag>Nothing in the design leads to this story yet</Flag> : null}
      {rules ? <StoryRules builds={builds} story={story} /> : null}
    </article>
  )
}

function Flag({ children }: { readonly children: string }) {
  return (
    <p role="status" className="flex items-center gap-2 text-sm">
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-warn" />
      {children}
    </p>
  )
}

function Peek({ shown, step, onOpen }: { readonly shown: Shown; readonly step: number; readonly onOpen: (step: number) => void }) {
  const { doc } = shown.view
  const view = shown.screens.find((s) => s.id === screenOfStep(doc, step))
  if (view === undefined) return null
  return (
    <section aria-label="Where the step is in the design" className="hidden shrink-0 items-end gap-3 border-b border-border p-3 md:order-first md:flex lg:order-none lg:w-80 lg:flex-col lg:items-stretch lg:gap-2 lg:border-b-0 lg:border-l lg:p-4">
      <button type="button" aria-label={`Open the ${view.name} screen in Design`} onClick={() => onOpen(step)} className="relative block h-36 w-56 shrink-0 overflow-hidden rounded-lg border border-border bg-background lg:h-96 lg:w-full">
        <iframe
          tabIndex={-1}
          title={`The ${view.name} screen with the step's parts lit`}
          sandbox=""
          srcDoc={litDocument(view.html, litBy(doc, step))}
          className="pointer-events-none absolute top-0 left-0 h-[200%] w-[200%] origin-top-left scale-50"
        />
      </button>
      <p className="text-xs text-muted-foreground">{view.name}</p>
    </section>
  )
}

interface EditorProps {
  readonly place: Place
  readonly shown: Shown
  readonly talk: Conversation | undefined
  readonly draft: Draft
  readonly draftNumber: number
  readonly waiting: boolean
  readonly cost: Cost
  readonly asking: boolean
  readonly send: Send
}

function useStepRows(steps: Draft["steps"]) {
  const [rows, setRows] = useState(() => steps.map(({ id }) => ({ id, key: id })))
  if (rows.length === steps.length && rows.every((row, at) => row.id === steps[at]?.id)) return rows
  const keys = new Map(rows.map(({ id, key }) => [id, key]))
  const next = steps.map(({ id }, at) => ({ id, key: keys.get(id) ?? (id > 0 ? rows[at]?.key : undefined) ?? id }))
  setRows(next)
  return next
}

function Editor({ place, shown, talk, draft, draftNumber, cost, asking, waiting, send }: EditorProps) {
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const [saving, setSaving] = useState(false)
  const rows = useStepRows(draft.steps)
  const busy = saving || waiting
  const { doc } = shown.view
  const ahead = savesAhead(doc, draft)
  const gone = draft.story > 0 && keptStory(doc, draft) === 0
  const last = draft.steps.length - 1
  const out = draft.sending !== 0
  const save = async () => {
    if (draft.title.trim() === "") return setProblem("Give the story a name first")
    if (!draft.dirty && !gone) return void send({ type: "discardDraft" })
    setSaving(true)
    await acted(place, saveDraft(place.org, place.project, doc, draft, draftNumber), (after) => capital(after.view.undo?.note ?? "Saved the story"))
    setSaving(false)
  }
  const saveAndUpdate = async () => {
    if (draft.title.trim() === "") return setProblem("Give the story a name first")
    await sent(place, sendStory(place.org, place.project, cost.size, doc, draft))
  }
  const answered = draft.replyTurn === 0 || asking || out ? undefined : talk?.done.find((turn) => turn.id === draft.replyTurn)
  const answer = answered === undefined ? undefined : answered.phase === "AskedBack" && answered.reply !== "" ? answered.reply : endedSaid(answered) ?? answered.reply
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!ahead && !out && !asking && !busy) void save()
  }
  const link = (step: number) => {
    void send({ type: "startLinking", stepId: step })
    navigate(to.tab(place.project, "design"))
  }
  return (
    <form aria-label={draft.story === 0 ? "New story" : "Edit story"} onSubmit={submit} className="flex flex-col gap-3 rounded-xl border border-ring bg-card p-4">
      {gone ? <Flag>This story was deleted. Save keeps it as a new story.</Flag> : null}
      {out ? <Flag>Updating the design</Flag> : null}
      {answer === undefined || answer === "" ? null : <p role="status" className="text-sm whitespace-pre-wrap md:hidden">{answer}</p>}
      <fieldset disabled={out || asking} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="story-title">Story name</Label>
        <Input id="story-title" autoFocus defaultValue={draft.title} placeholder="What does someone come to do?" aria-invalid={problem === undefined ? undefined : true} onChange={(event) => void send({ type: "retitle", text: event.target.value })} />
        {problem === undefined ? null : <span role="alert" className="text-xs text-destructive">{problem}</span>}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="story-purpose">What it is for</Label>
        <Input id="story-purpose" defaultValue={draft.purpose} placeholder="As a diner I want to book a table so that I know there is a place for me" onChange={(event) => void send({ type: "rewordPurpose", text: event.target.value })} />
      </div>
      <ol aria-label="Steps" className="flex flex-col gap-2">
        {draft.steps.map((p, n) => {
          const parts = keptLinks(doc, p).map((id) => partName(elementIn(shown.screens, id)))
          return (
            <li key={rows[n]?.key ?? p.id} className="flex flex-col gap-1">
              <div className="flex items-center gap-1.5">
                <span aria-hidden className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs tabular-nums">{n + 1}</span>
                <Label htmlFor={`step-${p.id}`} className="sr-only">{`Step ${n + 1}`}</Label>
                <Input
                  id={`step-${p.id}`}
                  autoFocus={p.text === "" && p.id === -draft.fresh && draft.fresh > (draft.story === 0 ? 1 : 0)}
                  defaultValue={p.text}
                  placeholder="What happens next?"
                  onChange={(event) => void send({ type: "editStep", stepId: p.id, text: event.target.value.trim() })}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.nativeEvent.isComposing) return
                    event.preventDefault()
                    void send({ type: "addStep", prior: p.id })
                  }}
                />
                <button type="button" aria-label={`Link step ${n + 1} to the design`} onClick={() => link(p.id)} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted"><Icon name="link" /></button>
                <button type="button" aria-label={`Move step ${n + 1} up`} disabled={n === 0} onClick={() => void send({ type: "moveStep", at: n, target: n - 1 })} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-40"><Icon name="up" /></button>
                <button type="button" aria-label={`Move step ${n + 1} down`} disabled={n === last} onClick={() => void send({ type: "moveStep", at: n, target: n + 1 })} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-40"><Icon name="down" /></button>
                <button type="button" aria-label={`Remove step ${n + 1}`} onClick={() => void send({ type: "removeStep", stepId: p.id })} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted"><Icon name="close" /></button>
              </div>
              <span className={parts.length === 0 ? "pl-7 text-xs text-warn" : "pl-7 text-xs text-muted-foreground"}>{parts.length === 0 ? "Not in the design yet" : capital(parts.join(", "))}</span>
            </li>
          )
        })}
      </ol>
      <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => void send({ type: "addStep", prior: 0 })}><Icon name="plus" />Add a step</Button>
      </fieldset>
      {out ? null : (
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" disabled={asking} onClick={() => void send({ type: "discardDraft" })}>Cancel</Button>
          {ahead ? (
            <>
              <Button type="button" data-story='spec/web/index.md, "Story: Write the stories and link them to the design"' data-quint="draftSaved" variant="outline" loading={saving} disabled={busy || asking} onClick={() => void save()}>Save only</Button>
              <Button type="button" data-story='spec/web/index.md, "Story: Send from the workspace"' data-quint="startSend" loading={asking} disabled={busy || asking || !cost.sendable} onClick={() => void saveAndUpdate()}>{`Save and update design · ${cost.said}`}</Button>
            </>
          ) : <Button type="submit" data-story='spec/web/index.md, "Story: Write the stories and link them to the design"' data-quint="draftSaved" loading={saving} disabled={busy || asking}>Save</Button>}
        </div>
      )}
      {out || !ahead ? null : <CostWhy cost={cost} />}
    </form>
  )
}

function CostWhy({ cost }: { readonly cost: Cost }) {
  return <p className="self-end text-xs text-muted-foreground">{usesSaid(weightOf(cost.size))}{cost.why ? ` · ${cost.why}` : null}</p>
}
