// spec/web/index.md, "Story: Send from the workspace"; spec/web/index.md, "Story: Work on the design on its canvas"; spec/web/index.md, "The composer's chips are the open comments no send has taken, in the order they were made, and a chip whose part was deleted says so"; spec/web/index.md, "Nothing is sent until Send, and only one send at a time waits for the server to take it"; spec/web/index.md, "Send is offered only when billing would hold what it uses, and otherwise the composer says why"; spec/web/index.md, "The size picker offers the sizes the plan sends at, and a size the plan does not allow is sent at Normal"; spec/design/index.md, "Story: Comment on an element"; spec/chat/index.md, "Story: Design by chatting"; spec/chat/index.md, "Story: Stop or cancel a send"; spec/chat/index.md, "Story: Every attempted generation settles its usage"
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Input, Label, Skeleton, Textarea } from "@repo/ui"
import { type FormEvent, type ReactNode, useRef, useState } from "react"
import type { Account } from "../../../gen/billing.effect.vibe"
import { allowanceOf, pointCents, pointUnits, sizeAllowed, weightOf } from "../../../gen/billing__prices.ts"
import { type Conversation, initial as quiet, type Turn } from "../../../gen/chat.ts"
import type { Comment } from "../../../gen/design.effect.vibe"
import { nameOf, sizes, type Size } from "../../../gen/models__sizes.ts"
import { chips, type Offer, offerOf, partGone, sizeFor } from "../../../gen/web.effect.vibe"
import { useMachine } from "../../../gen/web.react.ts"
import { cancelSend, chatReceipts, sendMessage, stopSend } from "../../chat.vibe"
import { dismissComment, rewordComment, type Shown } from "../../design.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { modelPrices } from "../../account.vibe"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { to } from "../../routes.ts"
import { dayText } from "../account/words.ts"
import { SetupProgress } from "../projects/SetupProgress.tsx"
import { acted, type Place, sent } from "./acting.tsx"
import { authorSaid, capital, elementIn, endedSaid, offerSaid, partName, type Person, senderSaid, sizeHints, turnUsage, usesSaid } from "./words.ts"

interface ComposerProps {
  readonly place: Place
  readonly shown: Shown | undefined
  readonly talk: Conversation | undefined
  readonly account: Account | undefined
  readonly unloaded: ReactNode
  readonly canEdit: boolean
  readonly viewer: string
  readonly people: ReadonlyArray<Person>
}

const turnsOf = (talk: Conversation): ReadonlyArray<Turn> => [...talk.done, ...(talk.busy ? [talk.current] : []), ...talk.queue]

export function Composer({ place, shown, talk, account, unloaded, canEdit, viewer, people }: ComposerProps) {
  const receipt = chatReceipts(account, place.org, place.project)
  const waiting = shown === undefined ? [] : chips([...shown.view.comments], talk ?? quiet)
  const loaded = shown !== undefined && talk !== undefined
  const empty = shown !== undefined && shown.view.doc.screens.length === 0
  const turns = talk === undefined ? [] : turnsOf(talk)
  return (
    <section aria-label="Chat" data-loaded={loaded ? "" : undefined} className="flex min-h-0 min-w-0 flex-1 flex-col border-border bg-card md:w-96 md:flex-none md:border-r">
      {talk?.provisioning ? <div className="px-3 pt-3 text-sm text-muted-foreground"><SetupProgress runtime={place.runtime} org={place.org} project={place.project} /></div> : null}
      <div className="flex min-h-0 flex-1 flex-col-reverse gap-2 overflow-y-auto p-3">
        {!loaded && unloaded === null ? (
          <div aria-busy="true" aria-label="Loading the conversation" className="flex flex-col gap-3">
            <Skeleton className="ml-auto h-10 w-2/3 rounded-lg" />
            <Skeleton className="h-16 w-5/6 rounded-lg" />
          </div>
        ) : turns.length === 0 ? (empty && canEdit ? <h2 className="text-center text-base font-semibold tracking-tight">What is this app for?</h2> : null) : (
          <ol aria-label="Conversation" aria-live="polite" className="flex shrink-0 flex-col gap-3 wrap-anywhere">
            {turns.map((turn) => <Exchange key={turn.id} place={place} shown={shown} talk={talk} receipt={receipt} turn={turn} canEdit={canEdit} viewer={viewer} people={people} />)}
          </ol>
        )}
      </div>
      {canEdit ? <Compose place={place} shown={shown} talk={talk} account={account} unloaded={unloaded} chipsWaiting={waiting} empty={empty} loaded={loaded} viewer={viewer} people={people} /> : (
        <p role="status" className="border-t border-border p-3 text-sm text-muted-foreground">You can view this design and comment on it. The chat is for people who can edit it.</p>
      )}
    </section>
  )
}

interface ExchangeProps {
  readonly place: Place
  readonly shown: Shown | undefined
  readonly talk: Conversation | undefined
  readonly receipt: ReturnType<typeof chatReceipts>
  readonly turn: Turn
  readonly canEdit: boolean
  readonly viewer: string
  readonly people: ReadonlyArray<Person>
}

function Exchange({ place, shown, talk, receipt, turn, canEdit, viewer, people }: ExchangeProps) {
  const queued = talk?.queue.some((t) => t.id === turn.id) ?? false
  const running = talk !== undefined && talk.busy && talk.current.id === turn.id
  const carried = (shown?.view.comments ?? []).filter((c) => turn.comments.includes(c.id))
  const asked = turn.cause === "Message" ? turn.text : turn.cause === "StoryEdit" ? "Save the story and update the design" : "Update the design to match the story"
  const cancel = () => void sent(place, cancelSend(place.org, place.project, turn.id))
  const sender = senderSaid(turn.who, viewer, people)
  return (
    <>
      <li aria-label={`${sender}: ${asked}`} className="flex flex-col items-end gap-1">
        <span className="text-xs text-muted-foreground">{sender}</span>
        <div className="flex max-w-[85%] flex-col gap-1.5 rounded-lg bg-muted px-3 py-2 text-sm">
          {carried.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {carried.map((c) => <li key={c.id} className="flex items-start gap-1.5 text-muted-foreground"><Icon name="comment" className="mt-0.5" /><span>{shown === undefined ? c.text : `${capital(partName(elementIn(shown.screens, c.element)))}: ${c.text}`}</span></li>)}
            </ul>
          ) : null}
          {asked === "" ? null : <p className="whitespace-pre-wrap">{asked}</p>}
        </div>
        {queued ? (
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            {talk?.provisioning ? "Waiting for project setup" : "Runs after the current change"}
            {canEdit ? <button type="button" className="underline" onClick={cancel}>Cancel</button> : null}
          </span>
        ) : null}
      </li>
      {queued ? null : <Reply place={place} shown={shown} canEdit={canEdit} receipt={receipt} turn={turn} running={running} viewer={viewer} />}
    </>
  )
}

function Reply({ place, shown, receipt, turn, running, canEdit, viewer }: Omit<ExchangeProps, "talk" | "people"> & { readonly running: boolean }) {
  const { state, send } = useMachine(place.runtime)
  if (running) {
    return (
      <li aria-busy="true" aria-label="The reply so far" className="text-sm whitespace-pre-wrap">
        {turn.reply === "" ? <span className="text-muted-foreground">Working on it</span> : turn.reply}
      </li>
    )
  }
  const usage = turnUsage(receipt, turn, viewer)
  const reuse = canEdit && turn.who === viewer && turn.cause === "Message" && turn.text !== "" && state?.typed === "" && state.asking === "NotAsking"
  if (turn.phase !== "Applied" && turn.phase !== "AskedBack") return (
    <li className="flex flex-col gap-1 text-sm">
      <span>{endedSaid(turn)}</span>
      <span className="text-xs text-muted-foreground">{usage}</span>
      {reuse ? (
        <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => {
          void send({ type: "typeMessage", text: turn.text })
          document.getElementById("chat-input")?.focus()
        }}>Use message again</Button>
      ) : null}
    </li>
  )
  const doc = shown?.view.doc
  const screens = doc?.screens.filter((s) => turn.screens.includes(s.id)) ?? []
  const stories = doc?.stories.filter((s) => turn.stories.includes(s.id)) ?? []
  const showChanges = (screen: number) => {
    void send({ type: "showScreen", screen })
    void send({ type: "switchSide", side: "Canvas" })
    navigate(to.tab(place.project, "design"))
  }
  return (
    <li className="flex flex-col gap-1.5 text-sm">
      <p className="whitespace-pre-wrap">{turn.reply}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {screens.map((s) => <button key={s.id} type="button" aria-label={`Show changes on ${s.name}`} className="flex items-center gap-1 underline" onClick={() => showChanges(s.id)}><Icon name="design" />{s.name}</button>)}
        {stories.map((s) => <Link key={s.id} to={to.story(place.project, s.id)} onClick={() => void send({ type: "switchSide", side: "Canvas" })} className="flex items-center gap-1"><Icon name="story" />{s.title}</Link>)}
        <span className="text-muted-foreground">{usage}</span>
      </div>
    </li>
  )
}

interface ComposeProps {
  readonly place: Place
  readonly shown: Shown | undefined
  readonly talk: Conversation | undefined
  readonly account: Account | undefined
  readonly unloaded: ReactNode
  readonly chipsWaiting: ReadonlyArray<Comment>
  readonly empty: boolean
  readonly loaded: boolean
  readonly viewer: string
  readonly people: ReadonlyArray<Person>
}

function Compose({ place, shown, talk, account, unloaded, chipsWaiting, empty, loaded, viewer, people }: ComposeProps) {
  const { state, send } = useMachine(place.runtime)
  const size = sizeFor(account?.plan ?? "Free", state?.modelSize ?? "Normal")
  const offer = account === undefined ? undefined : offerOf(account, size)
  const typed = state?.typed ?? ""
  const asking = state?.asking ?? "NotAsking"
  const running = talk !== undefined && talk.busy && (talk.current.phase === "Reserving" || talk.current.phase === "Asked") ? talk.current : undefined
  const blocked = offer === "NoCallsLeft" || offer === "TooFewAtThisSize" || offer === "AccountClosed"
  const nothing = typed.trim() === "" && chipsWaiting.length === 0
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const canSend = !nothing && offer === "SendIt" && asking === "NotAsking" && shown !== undefined && talk !== undefined
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!canSend) return
    await sent(place, sendMessage(place.org, place.project, size, chipsWaiting.map((c) => c.id)))
    inputRef.current?.focus()
  }
  const stop = (turn: Turn) => void sent(place, stopSend(place.org, place.project, turn.id))
  return (
    <div className="flex flex-col gap-2 border-t border-border p-3">
      {shown !== undefined && chipsWaiting.length > 0 ? (
        <ul aria-label="Comments to send" className="flex max-h-48 flex-col gap-1.5 overflow-y-auto">
          {chipsWaiting.map((c, at) => <Chip key={c.id} place={place} shown={shown} comment={c} n={at + 1} viewer={viewer} people={people} />)}
        </ul>
      ) : null}
      {unloaded}
      {blocked && account !== undefined ? <OutOfCalls project={place.project} account={account} offer={offer} size={size} /> : null}
      <form className="flex flex-col gap-2" onSubmit={(event) => void submit(event)}>
        <Label htmlFor="chat-input" className="sr-only">Message</Label>
        <Textarea
          ref={inputRef}
          id="chat-input"
          rows={3}
          className="max-h-[30dvh]"
          enterKeyHint="send"
          value={typed}
          readOnly={asking === "AskingMessage"}
          onChange={(event) => void send({ type: "typeMessage", text: event.target.value })}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return
            event.preventDefault()
            event.currentTarget.form?.requestSubmit()
          }}
          placeholder={!loaded ? "" : empty ? "Say what your app is for" : chipsWaiting.length > 0 ? "Add anything else, or just send" : "Say what to change"}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SizePicker place={place} account={account} size={size} />
          <span className="flex flex-wrap items-center justify-end gap-2">
            {running === undefined ? null : <Button type="button" variant="ghost" size="sm" onClick={() => stop(running)}><Icon name="close" />Stop</Button>}
            {blocked ? null : (
              <>
                <span id="send-estimate" className="text-xs text-muted-foreground">{usesSaid(weightOf(size))}</span>
                <Button type="submit" size="sm" aria-describedby="send-estimate" loading={asking === "AskingMessage"} disabled={!canSend}>
                  <Icon name="arrow" />Send
                </Button>
              </>
            )}
          </span>
        </div>
      </form>
      {offer === "CallsInUse" && account !== undefined ? <p className="text-xs text-muted-foreground">{offerSaid(offer, account, size)}</p> : null}
    </div>
  )
}

function OutOfCalls({ project, account, offer, size }: { readonly project: string; readonly account: Account; readonly offer: Offer; readonly size: Size }) {
  const back = account.periodEnds > 0 ? `They come back on ${dayText(account.periodEnds)}.` : "They come back at the start of next month."
  const title = offer === "AccountClosed" ? "Your account is closed"
    : offer === "TooFewAtThisSize" ? `Not enough points left for ${size}`
    : `You have used your ${(pointCents(allowanceOf(account.plan)) / 100).toLocaleString("en-US")} ${account.plan === "Free" ? "free " : ""}points`
  const more = offer === "AccountClosed" ? "Nothing can be sent from it." : offer === "TooFewAtThisSize" ? `A smaller size still works. ${back}` : `${back} Everything you made stays open and shareable, and editing text is still free.`
  return (
    <div role="status" className="flex items-start gap-3 rounded-lg border border-border bg-background p-3 text-sm">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <strong>{title}</strong>
        <span className="text-xs text-muted-foreground">{more}</span>
      </div>
      {offer === "AccountClosed" ? null : <Button asChild size="sm" variant="outline"><Link to={to.plansFrom(project)}>See plans</Link></Button>}
    </div>
  )
}

function SizePicker({ place, account, size }: { readonly place: Place; readonly account: Account | undefined; readonly size: Size }) {
  const { send } = useMachine(place.runtime)
  const plan = account?.plan ?? "Free"
  const prices = useLive(place.runtime, "generation-prices", modelPrices)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`Size: ${size}. ${sizeHints[size]}`} className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
        {size}<Icon name="down" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" aria-label="Size" className="w-72">
        {sizes.map((each) => {
          const ok = sizeAllowed(plan, each)
          const price = prices.kind === "value" ? prices.value.find((row) => row.size === each) : undefined
          const discount = 1 - (price?.discount ?? 0) / 100
          const input = ((price?.inputNano ?? 0) * 5000 / pointUnits * discount).toFixed(2)
          const output = ((price?.outputNano ?? 0) * 5000 / pointUnits * discount).toFixed(2)
          return (
            <DropdownMenuItem key={each} role="menuitemradio" aria-checked={each === size} disabled={!ok} onSelect={() => void send({ type: "chooseSize", modelSize: each })}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1 font-medium">{each}{each === size ? <Icon name="check" /> : null}</span>
                  <span className="text-xs whitespace-nowrap text-muted-foreground">{ok ? usesSaid(weightOf(each)) : "On paid plans"}</span>
                </span>
                <span className="text-xs">{sizeHints[each]}</span>
                <span className="text-xs text-muted-foreground">{nameOf(each)}</span>
                {ok ? <span className="text-xs text-muted-foreground">{price === undefined ? "Current estimate unavailable" : `${price.discount === undefined ? "Catalog ceiling" : "Estimated"}: ${input} input / ${output} output points per 1M tokens`}</span> : null}
              </span>
            </DropdownMenuItem>
          )
        })}
        {plan === "Free" ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => navigate(to.plansFrom(place.project))}><Icon name="arrow" />See plans</DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

interface ChipProps {
  readonly place: Place
  readonly shown: Shown
  readonly comment: Comment
  readonly n: number
  readonly viewer: string
  readonly people: ReadonlyArray<Person>
}

function Chip({ place, shown, comment, n, viewer, people }: ChipProps) {
  const [saving, setSaving] = useState(false)
  const [rewording, setRewording] = useState<string | undefined>(undefined)
  const gone = partGone(shown.view.doc, comment)
  const label = gone ? "This part was removed" : capital(partName(elementIn(shown.screens, comment.element)))
  const from = authorSaid(comment, viewer, people)
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    const text = rewording?.trim() ?? ""
    if (text === "" || text === comment.text) return setRewording(undefined)
    setSaving(true)
    const done = await acted(place, rewordComment(place.org, place.project, comment.id, text))
    setSaving(false)
    if (done !== undefined) setRewording(undefined)
  }
  if (rewording !== undefined) {
    return (
      <li data-comment={comment.id}>
        <form className="flex items-center gap-1.5 rounded-md border border-border bg-background p-1.5" onSubmit={(event) => void save(event)}>
          <Label htmlFor={`chip-${comment.id}`} className="sr-only">{gone ? "Reword the comment on a removed part" : `Reword the comment on ${label}`}</Label>
          <Input id={`chip-${comment.id}`} autoFocus maxLength={2000} readOnly={saving} value={rewording} onChange={(event) => setRewording(event.target.value)} />
          <Button type="submit" size="sm" loading={saving}>Save</Button>
          <button type="button" disabled={saving} aria-label="Keep the comment as it was" className="rounded-md p-1 text-muted-foreground hover:bg-muted" onClick={() => setRewording(undefined)}><Icon name="close" /></button>
        </form>
      </li>
    )
  }
  return (
    <li data-comment={comment.id} className="flex items-start gap-2 rounded-md border border-border bg-background p-1.5 text-sm" data-gone={gone ? "" : undefined}>
      <span aria-hidden className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground tabular-nums">{n}</span>
      <button
        type="button"
        title="Reword this comment"
        aria-label={`${label}: ${comment.text}${from === undefined ? "" : `, ${from}`}`}
        className="flex min-w-0 flex-1 flex-col text-left"
        onClick={() => setRewording(comment.text)}
      >
        <strong className={gone ? "truncate text-muted-foreground" : "truncate"}>{label}</strong>
        <span className="truncate text-muted-foreground">{comment.text}</span>
        {from === undefined ? null : <span className="truncate text-xs text-muted-foreground">{capital(from)}</span>}
      </button>
      <button
        type="button"
        aria-label={gone ? "Remove the comment on a removed part" : `Remove the comment on ${label}`}
        className="rounded-md p-1 text-muted-foreground hover:bg-muted"
        onClick={() => void acted(place, dismissComment(place.org, place.project, comment.id), () => "Comment removed", false)}
      >
        <Icon name="close" />
      </button>
    </li>
  )
}
