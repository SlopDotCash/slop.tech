// spec/web/index.md, "Story: Work on the design on its canvas"; spec/web/index.md, "Story: Write the stories and link them to the design"; spec/design/index.md, "Story: Edit the design by hand"; spec/design/index.md, "Story: Delete an element and its story follows"; spec/design/index.md, "Story: Comment on an element"
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  Input,
  Label,
  useToast,
} from "@repo/ui"
import { type FormEvent, type ReactNode, useCallback, useRef, useState } from "react"
import { useMachine } from "../../../gen/web.react.ts"
import { chips, litBy, marksOn, type Mode, pickedIn, placesOf, screenOfStep, screenShown, goneSteps, goneStories, type Web } from "../../../gen/web.effect.vibe"
import type { Doc } from "../../../gen/design.effect.vibe"
import { type Conversation, initial as quiet } from "../../../gen/chat.ts"
import { comment, deleteElement, deleteScreen, editText, moveScreen, renameScreen, type ScreenView, screenNamed, type Shown } from "../../design.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { navigate } from "../../location.ts"
import { to } from "../../routes.ts"
import { FormDialog } from "../projects/ProjectDialogs.tsx"
import { acted, type Place, undoOrRedo } from "./acting.tsx"
import { type Box, frameDocument, type FrameView, fromFrame, toFrame } from "./bridge.ts"
import { Thumb } from "./Thumb.tsx"
import { capital, elementIn, lostScreens, partName, removedSaid } from "./words.ts"

interface CanvasProps {
  readonly place: Omit<Place, "toast">
  readonly shown: Shown
  readonly talk: Conversation | undefined
  readonly canEdit: boolean
  readonly storiesAt?: string
  readonly ask?: ReactNode
}

const modes: ReadonlyArray<readonly [Mode, string]> = [["Use", "Use"], ["Comment", "Comment"]]

const linkingStep = (state: Web | undefined) => (state?.drafting ? state.draft.steps.find((p) => p.id === state.draft.linking) : undefined)

const litNow = (doc: Doc, state: Web | undefined): ReadonlyArray<number> => {
  const linking = linkingStep(state)
  if (linking !== undefined) return linking.links
  return state === undefined || state.lit === 0 ? [] : litBy(doc, state.lit)
}

export function DesignCanvas({ place: where, shown, talk = quiet, canEdit, storiesAt, ask }: CanvasProps) {
  const { toast } = useToast()
  const place: Place = { ...where, toast: (input) => toast({ ...input, local: true }) }
  const { state, send, can } = useMachine(where.runtime)
  const [channel] = useState(() => crypto.randomUUID())
  const [nonce] = useState(() => crypto.randomUUID())
  const [editing, setEditing] = useState(0)
  const [box, setBox] = useState<Box | undefined>(undefined)
  const [renaming, setRenaming] = useState(false)
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  const { doc } = shown.view
  const screenId = state === undefined ? 0 : screenShown(doc, state)
  const screen = shown.screens.find((s) => s.id === screenId)
  const picked = state === undefined ? 0 : pickedIn(doc, state)
  const editingNow = editing === picked ? editing : 0
  const mode = state?.mode ?? "Use"
  const linking = linkingStep(state)
  const lit = litNow(doc, state)
  const { runtime, org, project, nameOf } = where

  const marks = (screen?.elements ?? []).flatMap((e) => {
    const numbers = marksOn([...shown.view.comments], talk, e.id)
    return numbers.length === 0 ? [] : [[e.id, numbers.join(",")] as const]
  })
  const view = JSON.stringify({ mode, picked, editing: editingNow, marks, lit } satisfies FrameView)

  const attach = useCallback((node: HTMLIFrameElement | null) => {
    frameRef.current = node
    if (node === null) return
    const placed: Place = { runtime, org, project, nameOf, toast: (input) => toast({ ...input, local: true }) }
    const tell = () => node.contentWindow?.postMessage(toFrame.view(channel, view), "*")
    const heard = (event: MessageEvent) => {
      if (event.source !== node.contentWindow) return
      const message = fromFrame(event.data, channel)
      if (message === undefined) return
      switch (message.kind) {
        case "ready":
          tell()
          return
        case "pick":
          setEditing(0)
          setBox(message.box)
          if (linking !== undefined) {
            if (message.element !== 0) void send({ type: "toggleLink", element: message.element })
            return
          }
          void send(message.element === 0 ? { type: "letGo" } : { type: "pick", element: message.element })
          return
        case "go": {
          const target = screenNamed(doc, message.to)
          if (target !== undefined) void send({ type: "showScreen", screen: target })
          return
        }
        case "edited": {
          if (message.words === "") {
            placed.toast({ id: "design", title: "Type the new words, or press Esc to keep the old ones." })
            return
          }
          if (message.words === elementIn(shown.screens, message.element)?.words) {
            setEditing(0)
            return
          }
          void acted(placed, editText(org, project, message.element, message.words), (after) => capital(after.view.undo?.note ?? "Changed the words")).then((saved) => { if (saved !== undefined) setEditing(0) })
          return
        }
        case "cancel":
          setEditing(0)
          return
        case "undo":
        case "redo":
          if (canEdit) void undoOrRedo(placed, message.kind, shown.view)
          return
        default: {
          const _exhaustive: never = message
          return _exhaustive
        }
      }
    }
    tell()
    window.addEventListener("message", heard)
    return () => window.removeEventListener("message", heard)
  }, [channel, view, doc, shown.screens, shown.view, canEdit, runtime, org, project, nameOf, toast, send, linking])

  if (screen === undefined) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState title={doc.screens.length === 0 ? "Say what you want to make in the chat. Your design appears here." : "Loading the screen"} />
      </div>
    )
  }

  const at = doc.screens.findIndex((s) => s.id === screen.id)
  const srcDoc = frameDocument(screen.html, channel, nonce)
  const hint = mode === "Comment"
    ? canEdit ? "Pick any part of the design to comment on it or change it" : "Pick any part of the design to comment on it"
    : state?.switched ? undefined : canEdit ? "To comment on a part or change it, switch to Comment" : "To comment on a part, switch to Comment"

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-2 [@media(max-height:30rem)]:py-1">
        {canEdit ? (
          <DropdownMenu>
            <DropdownMenuTrigger aria-label={`${screen.name}, screen menu`} className="flex max-w-48 items-center gap-1 rounded-md px-2 py-1 text-sm font-medium hover:bg-muted">
              <span className="truncate">{screen.name}</span>
              <Icon name="down" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onSelect={() => setRenaming(true)}>Rename</DropdownMenuItem>
              {at > 0 ? <DropdownMenuItem onSelect={() => void acted(place, moveScreen(org, project, at, at - 1), (after) => capital(after.view.undo?.note ?? "Moved the screen"))}>Move left</DropdownMenuItem> : null}
              {at < doc.screens.length - 1 ? <DropdownMenuItem onSelect={() => void acted(place, moveScreen(org, project, at, at + 1), (after) => capital(after.view.undo?.note ?? "Moved the screen"))}>Move right</DropdownMenuItem> : null}
              {doc.screens.length > 1 ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => void acted(place, deleteScreen(org, project, screen.id), (after) => removedSaid(`the ${screen.name} screen`, goneSteps(doc, after.view.doc), goneStories(doc, after.view.doc), lostScreens(shown, after)))}
                  >
                    Delete
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : <strong className="truncate px-2 text-sm">{screen.name}</strong>}
        {linking !== undefined ? (
          <Linking
            n={(state?.draft.steps.findIndex((p) => p.id === linking.id) ?? 0) + 1}
            text={linking.text}
            onDone={() => {
              void send({ type: "stopLinking" })
              navigate(to.tab(project, "stories"))
            }}
          />
        ) : state !== undefined && state.lit !== 0 ? (
          <StepLabel doc={doc} step={state.lit} onShow={(step) => void send({ type: "showStep", stepId: step, screen: screenOfStep(doc, step) })} />
        ) : hint === undefined ? null : <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{hint}</p>}
        <div role="group" aria-label="What a click does" hidden={linking !== undefined} className={linking === undefined ? "ml-auto flex rounded-md border border-border p-0.5" : "hidden"}>
          {modes.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              disabled={!can({ type: "switchMode", mode: id })}
              onClick={() => {
                setEditing(0)
                void send({ type: "switchMode", mode: id })
              }}
              className="rounded-sm px-2.5 py-1 text-xs font-medium text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="relative min-h-40 flex-1 bg-muted p-2 md:p-4 [@media(max-height:30rem)]:p-1">
        <iframe
          ref={attach}
          data-design-canvas=""
          title={`The ${screen.name} screen`}
          sandbox="allow-scripts"
          srcDoc={srcDoc}
          className="size-full rounded-lg border border-border bg-background"
        />
        {picked !== 0 ? (
          <Picked
            key={picked}
            place={place}
            shown={shown}
            element={picked}
            box={box}
            talk={talk}
            canEdit={canEdit}
            storiesAt={storiesAt ?? to.tab(project, "stories")}
            ask={ask}
            editing={editingNow === picked}
            onEdit={() => {
              frameRef.current?.focus()
              setEditing(picked)
            }}
            onSave={() => frameRef.current?.contentWindow?.postMessage(toFrame.save(channel), "*")}
            onCancel={() => setEditing(0)}
            onDone={() => {
              setEditing(0)
              void send({ type: "letGo" })
            }}
          />
        ) : null}
      </div>
      <Strip
        shown={shown}
        talk={talk}
        current={screen.id}
        onShow={(id) => {
          setEditing(0)
          void send({ type: "showScreen", screen: id })
        }}
      />
      {renaming ? <RenameScreen place={place} screen={screen} onClose={() => setRenaming(false)} /> : null}
    </div>
  )
}

interface PickedProps {
  readonly place: Place
  readonly shown: Shown
  readonly element: number
  readonly box: Box | undefined
  readonly talk: Conversation
  readonly canEdit: boolean
  readonly storiesAt: string
  readonly ask: ReactNode
  readonly editing: boolean
  readonly onEdit: () => void
  readonly onSave: () => void
  readonly onCancel: () => void
  readonly onDone: () => void
}

function Picked({ place, shown, element, box, talk, canEdit, storiesAt, ask, editing, onEdit, onSave, onCancel, onDone }: PickedProps) {
  const [noting, setNoting] = useState(!canEdit)
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const { doc, comments } = shown.view
  const shownElement = shown.screens.flatMap((s) => s.elements).find((e) => e.id === element)
  const name = partName(shownElement)
  const waiting = chips([...comments], talk).filter((c) => c.element === element)
  const places = placesOf(doc, element)
  const top = `clamp(0.5rem, ${box === undefined ? 16 : box.y + box.height + 24}px, 100% - ${editing ? "7rem" : "14rem"})`
  const left = `clamp(0.5rem, ${(box?.x ?? 0) + 16}px, 100% - 18.5rem)`
  const addComment = async (event: FormEvent) => {
    event.preventDefault()
    if (note.trim() === "") return
    setBusy(true)
    const done = await acted(place, comment(place.org, place.project, element, note.trim()))
    setBusy(false)
    if (done !== undefined) onDone()
  }
  const remove = () => void acted(place, deleteElement(place.org, place.project, element), (after) => removedSaid(name, goneSteps(doc, after.view.doc), goneStories(doc, after.view.doc), lostScreens(shown, after)))
  return (
    <div
      role="dialog"
      aria-label={capital(name)}
      style={{ top, left, maxHeight: `calc(100% - ${top} - 0.5rem)` }}
      className="absolute z-20 flex w-72 max-w-[calc(100%-1rem)] flex-col gap-3 overflow-y-auto rounded-lg border border-border bg-popover p-3 text-sm text-popover-foreground shadow-md"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing) onDone()
      }}
    >
      <div className="flex items-center gap-2">
        <strong className="min-w-0 flex-1 truncate">{capital(name)}</strong>
        <button type="button" aria-label="Close" className="rounded-md p-1 text-muted-foreground hover:bg-muted" onClick={onDone}><Icon name="close" /></button>
      </div>
      {waiting.length > 0 ? (
        <ul aria-label="Comments waiting" className="flex flex-col gap-1">
          {waiting.map((c) => <li key={c.id} className="flex items-start gap-2 text-muted-foreground"><Icon name="comment" className="mt-0.5" /><span>{c.text}</span></li>)}
        </ul>
      ) : null}
      {editing ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">Type on the design</span>
          <span className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
            <Button size="sm" data-story='spec/design/index.md, "Story: Edit the design by hand"' data-quint="editText" onClick={onSave}>Save</Button>
          </span>
        </div>
      ) : noting && ask !== undefined ? ask : noting ? (
        <form className="flex flex-col gap-2" onSubmit={(event) => void addComment(event)}>
          <Label htmlFor="design-note" className="sr-only">{`Comment on ${name}`}</Label>
          <Input id="design-note" autoFocus maxLength={2000} placeholder="What should change?" value={note} onChange={(event) => setNote(event.target.value)} />
          <div className="flex justify-between gap-2">
            {canEdit ? <Button type="button" size="sm" variant="ghost" onClick={() => setNoting(false)}>Back</Button> : <span />}
            <Button type="submit" size="sm" loading={busy} disabled={busy}>Add comment</Button>
          </div>
        </form>
      ) : (
        <div role="menu" className="flex flex-col">
          <button type="button" role="menuitem" className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted" onClick={() => setNoting(true)}><Icon name="comment" />Comment</button>
          {shownElement !== undefined && shownElement.words !== "" ? (
            <button type="button" role="menuitem" className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted" onClick={onEdit}><Icon name="pencil" />Edit text</button>
          ) : null}
          <button type="button" role="menuitem" className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-destructive hover:bg-muted" onClick={remove}><Icon name="trash" />Delete</button>
        </div>
      )}
      {places.length === 0 ? (
        <p className="text-xs text-muted-foreground">Not part of a story yet</p>
      ) : (
        <ul aria-label="Stories" className="flex flex-col gap-1 text-xs">
          {places.map((p) => (
            <li key={`${p.story}/${p.step}`} className="flex flex-col">
              <Link to={storiesAt.startsWith("#") ? storiesAt : to.story(place.project, p.story)} className="font-medium">{p.title}</Link>
              <span className="text-muted-foreground">{`Step ${p.at} of ${p.of}: ${p.text}`}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Linking({ n, text, onDone }: { readonly n: number; readonly text: string; readonly onDone: () => void }) {
  return (
    <div role="status" className="flex min-w-0 flex-1 items-center gap-2 text-sm">
      <Icon name="link" />
      <span className="min-w-0 flex-1 truncate">{`Pick the parts for step ${n}${text === "" ? "" : `: ${text}`}`}</span>
      <Button size="sm" onClick={onDone}>Done</Button>
    </div>
  )
}

function StepLabel({ doc, step, onShow }: { readonly doc: Doc; readonly step: number; readonly onShow: (step: number) => void }) {
  const story = doc.stories.find((s) => s.steps.some((p) => p.id === step))
  if (story === undefined) return null
  const at = story.steps.findIndex((p) => p.id === step)
  const near = (by: -1 | 1) => story.steps.slice(by === 1 ? at + 1 : 0, by === 1 ? undefined : at).filter((p) => litBy(doc, p.id).length > 0).at(by === 1 ? 0 : -1)
  const before = near(-1)
  const next = near(1)
  return (
    <div role="status" className="flex min-w-0 flex-1 items-center gap-1 text-sm">
      <span className="min-w-0 flex-1 truncate"><strong>{story.title}</strong>{` · step ${at + 1} of ${story.steps.length}: ${story.steps[at]?.text ?? ""}`}</span>
      <button type="button" aria-label="Previous step" disabled={before === undefined} onClick={() => before !== undefined && onShow(before.id)} className="rounded-md p-1 text-muted-foreground hover:bg-muted disabled:opacity-40"><Icon name="up" /></button>
      <button type="button" aria-label="Next step" disabled={next === undefined} onClick={() => next !== undefined && onShow(next.id)} className="rounded-md p-1 text-muted-foreground hover:bg-muted disabled:opacity-40"><Icon name="down" /></button>
    </div>
  )
}

function Strip({ shown, talk, current, onShow }: { readonly shown: Shown; readonly talk: Conversation; readonly current: number; readonly onShow: (screen: number) => void }) {
  const open = chips([...shown.view.comments], talk)
  return (
    <nav aria-label="Screens" data-story='spec/web/index.md, "Story: Work on the design on its canvas"' data-quint="showScreen" className="flex shrink-0 gap-2 overflow-x-auto border-t border-border bg-card p-2 [@media(max-height:30rem)]:py-0.5">
      {shown.view.doc.screens.map((s) => {
        const view = shown.screens.find((v) => v.id === s.id)
        const waiting = open.filter((c) => view?.elements.some((e) => e.id === c.element)).length
        return (
          <button
            key={s.id}
            type="button"
            aria-current={s.id === current ? "true" : undefined}
            aria-label={waiting > 0 ? `${s.name}, ${waiting} ${waiting === 1 ? "comment" : "comments"} waiting` : s.name}
            onClick={() => onShow(s.id)}
            className="flex w-28 shrink-0 flex-col gap-1 rounded-md border border-transparent p-1 text-left hover:bg-muted aria-[current=true]:border-ring [@media(max-height:30rem)]:flex-row [@media(max-height:30rem)]:items-center"
          >
            <Thumb view={view} className="h-16 [@media(max-height:30rem)]:h-6 [@media(max-height:30rem)]:w-10 [@media(max-height:30rem)]:shrink-0" />
            <span className="flex items-center gap-1 truncate text-xs">
              <span className="truncate">{s.name}</span>
              {waiting > 0 ? <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-primary" /> : null}
            </span>
          </button>
        )
      })}
    </nav>
  )
}

function RenameScreen({ place, screen, onClose }: { readonly place: Place; readonly screen: ScreenView; readonly onClose: () => void }) {
  const [name, setName] = useState(screen.name)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const submit = async () => {
    const next = name.trim()
    if (next === "") return setProblem("Give the screen a name.")
    if (next === screen.name) return onClose()
    setBusy(true)
    const done = await acted(place, renameScreen(place.org, place.project, screen.id, next), (after) => capital(after.view.undo?.note ?? "Renamed the screen"))
    setBusy(false)
    if (done !== undefined) onClose()
  }
  return (
    <FormDialog title="Rename screen" open busy={busy} problem={problem} submit="Save" onClose={onClose} onSubmit={() => void submit()}>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="screen-name">Screen name</Label>
        <Input id="screen-name" value={name} onChange={(event) => setName(event.target.value)} />
      </div>
    </FormDialog>
  )
}
