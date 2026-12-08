// spec/web/index.md, "Story: Work on the design on its canvas"; spec/web/index.md, "The composer's chips are the open comments in the order they were made, and a chip whose part was deleted says so"; spec/design/index.md, "Story: Comment on an element"
import { Button, Input, Label, Textarea } from "@repo/ui"
import { type FormEvent, useState } from "react"
import { chips, partGone } from "../../../gen/web.effect.vibe"
import type { Comment } from "../../../gen/design.effect.vibe"
import { dismissComment, rewordComment, type Shown } from "../../design.vibe"
import { Icon } from "../../Icon.tsx"
import { acted, type Place } from "./acting.tsx"
import { authorSaid, capital, elementIn, partName } from "./words.ts"

interface ComposerProps {
  readonly place: Place
  readonly shown: Shown | undefined
  readonly canEdit: boolean
  readonly viewer: string
}

export function Composer({ place, shown, canEdit, viewer }: ComposerProps) {
  const [draft, setDraft] = useState("")
  const waiting = shown === undefined ? [] : chips([...shown.view.comments])
  const empty = shown === undefined || shown.view.doc.screens.length === 0
  return (
    <section aria-label="Chat" className="flex min-h-0 flex-1 flex-col border-border bg-card md:w-96 md:flex-none md:border-r">
      <div className="flex min-h-0 flex-1 flex-col justify-end gap-2 overflow-y-auto p-3">
        {empty ? <h2 className="text-center text-base font-semibold tracking-tight">What is this app for?</h2> : null}
      </div>
      <div className="flex flex-col gap-2 border-t border-border p-3">
        {shown !== undefined && waiting.length > 0 ? (
          <ul aria-label="Comments to send" className="flex max-h-48 flex-col gap-1.5 overflow-y-auto">
            {waiting.map((c, at) => <Chip key={c.id} place={place} shown={shown} comment={c} n={at + 1} canEdit={canEdit} viewer={viewer} />)}
          </ul>
        ) : null}
        <Label htmlFor="chat-input" className="sr-only">Message</Label>
        <Textarea
          id="chat-input"
          rows={3}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={empty ? "Say what your app is for" : waiting.length > 0 ? "Add anything else, or just send" : "Say what to change"}
        />
      </div>
    </section>
  )
}

interface ChipProps {
  readonly place: Place
  readonly shown: Shown
  readonly comment: Comment
  readonly n: number
  readonly canEdit: boolean
  readonly viewer: string
}

function Chip({ place, shown, comment, n, canEdit, viewer }: ChipProps) {
  const [rewording, setRewording] = useState<string | undefined>(undefined)
  const gone = partGone(shown.view.doc, comment)
  const label = gone ? "This part was removed" : capital(partName(elementIn(shown.screens, comment.element)))
  const from = authorSaid(comment, viewer)
  const save = async (event: FormEvent) => {
    event.preventDefault()
    const text = rewording?.trim() ?? ""
    if (text === "" || text === comment.text) return setRewording(undefined)
    const done = await acted(place, rewordComment(place.org, place.project, comment.id, text))
    if (done !== undefined) setRewording(undefined)
  }
  if (rewording !== undefined) {
    return (
      <li>
        <form className="flex items-center gap-1.5 rounded-md border border-border bg-background p-1.5" onSubmit={(event) => void save(event)}>
          <Label htmlFor={`chip-${comment.id}`} className="sr-only">{gone ? "Reword the comment on a removed part" : `Reword the comment on ${label}`}</Label>
          <Input id={`chip-${comment.id}`} autoFocus value={rewording} onChange={(event) => setRewording(event.target.value)} />
          <Button type="submit" size="sm">Save</Button>
          <button type="button" aria-label="Keep the comment as it was" className="rounded-md p-1 text-muted-foreground hover:bg-muted" onClick={() => setRewording(undefined)}><Icon name="close" /></button>
        </form>
      </li>
    )
  }
  return (
    <li className="flex items-start gap-2 rounded-md border border-border bg-background p-1.5 text-sm" data-gone={gone ? "" : undefined}>
      <span aria-hidden className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground tabular-nums">{n}</span>
      <button
        type="button"
        disabled={!canEdit}
        title={canEdit ? "Reword this comment" : undefined}
        aria-label={`${label}: ${comment.text}${from === undefined ? "" : `, ${from}`}`}
        className="flex min-w-0 flex-1 flex-col text-left"
        onClick={() => setRewording(comment.text)}
      >
        <strong className={gone ? "truncate text-muted-foreground" : "truncate"}>{label}</strong>
        <span className="truncate text-muted-foreground">{comment.text}</span>
        {from === undefined ? null : <span className="truncate text-xs text-muted-foreground">{capital(from)}</span>}
      </button>
      {canEdit ? (
        <button
          type="button"
          aria-label={gone ? "Remove the comment on a removed part" : `Remove the comment on ${label}`}
          className="rounded-md p-1 text-muted-foreground hover:bg-muted"
          onClick={() => void acted(place, dismissComment(place.org, place.project, comment.id), () => "Comment removed", false)}
        >
          <Icon name="close" />
        </button>
      ) : null}
    </li>
  )
}
