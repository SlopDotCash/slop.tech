// spec/chat/index.md, "Story: Design by chatting"; spec/chat/index.md, "Story: Stop or cancel a send"; spec/chat/index.md, "Story: Every attempted generation settles its usage"; spec/billing/index.md, "Story: Use credits"
import { weightOf } from "../../gen/billing__prices.ts"
import { changesSomething, type Conversation, enabled, type Event, initial, type Sender, step, type Turn, type Why } from "../../gen/chat.ts"
import type { Comment, Doc } from "../../gen/design.ts"
import { sizes } from "../../gen/models__sizes.ts"
import { sendTrace } from "@vc/kit"
import { chatReceiptId } from "../chat.vibe"
import { isRecord, type Person, text, type TwinClock } from "./accountTwin.ts"
import type { CallKept } from "./appTwin.ts"

export interface HelperStep {
  readonly id?: number
  readonly text: string
  readonly screen?: string
  readonly elements: ReadonlyArray<string>
}

export interface HelperStory {
  readonly id?: number
  readonly title: string
  readonly purpose: string
  readonly behind: boolean
  readonly steps: ReadonlyArray<HelperStep>
}

export interface HelperChange {
  readonly summary: string
  readonly screens: ReadonlyArray<{ readonly id?: number; readonly name: string; readonly html: string }>
  readonly stories: ReadonlyArray<HelperStory>
  readonly removed: ReadonlyArray<number>
}

export interface Asked {
  readonly turn: Turn
  readonly doc: Doc
  readonly design: HelperChange
  readonly comments: ReadonlyArray<Comment>
  readonly draft: unknown
}

export type Script =
  | { readonly kind: "change"; readonly change: HelperChange }
  | { readonly kind: "question"; readonly reply: string }
  | { readonly kind: "fail"; readonly why: Why }

export type Helper = (asked: Asked) => Script

export interface Landed {
  readonly revision: number
  readonly screens: ReadonlyArray<number>
  readonly stories: ReadonlyArray<number>
}

export interface ChatKept {
  talks: Record<string, Conversation>
  drafts: Record<string, unknown>
  calls: Array<CallKept>
}

interface Where {
  readonly org: string
  readonly project: string
}

interface Billing {
  readonly hold: (person: string, held: string, size: Turn["modelSize"]) => Why
  readonly settle: (person: string, held: string, used: boolean) => void
}

interface Designs {
  readonly shown: (at: Where) => { readonly doc: Doc; readonly comments: ReadonlyArray<Comment>; readonly design: HelperChange }
  readonly land: (at: Where, change: HelperChange & { readonly comments: ReadonlyArray<number> }, who: string) => Landed | undefined
}

const unreachable: Helper = () => ({ kind: "fail", why: "Unreachable" })

const causes = new Set(["Message", "StoryEdit", "StoryUpdate"])

const numbers = (value: unknown) => (Array.isArray(value) ? [...new Set(value.filter((n): n is number => typeof n === "number"))] : [])

const sameStory = (was: HelperStory, story: HelperStory) =>
  was.title === story.title && was.purpose === story.purpose && was.behind === story.behind && was.steps.length === story.steps.length &&
  was.steps.every((step, i) => step.id === story.steps[i]?.id && step.text === story.steps[i]?.text && step.elements.join() === story.steps[i]?.elements.join())

function touchedBy(design: HelperChange, change: HelperChange) {
  const screens = change.screens.flatMap((screen) => {
    const was = design.screens.find((s) => s.id === screen.id)
    return was !== undefined && was.name === screen.name && was.html === screen.html ? [] : [screen.id ?? -1]
  })
  const stories = change.stories.flatMap((story) => {
    const was = design.stories.find((s) => s.id === story.id)
    return was !== undefined && sameStory(was, story) ? [] : [story.id ?? -1]
  })
  const gone = (id: number | undefined) => id !== undefined && change.removed.includes(id)
  return {
    screens: [...screens, ...design.screens.filter((s) => gone(s.id)).flatMap((s) => (s.id === undefined ? [] : [s.id]))],
    stories: [...stories, ...design.stories.filter((s) => gone(s.id)).flatMap((s) => (s.id === undefined ? [] : [s.id]))],
  }
}

function scopeOf(doc: Doc, open: ReadonlyArray<Comment>, comments: ReadonlyArray<number>): Array<number> {
  const elements = open.filter((c) => comments.includes(c.id)).map((c) => c.element)
  const screens = new Set(doc.elements.filter((e) => elements.includes(e.id)).map((e) => e.screen))
  const onScreens = new Set(doc.elements.filter((e) => screens.has(e.screen)).map((e) => e.id))
  return [...screens, ...doc.stories.filter((s) => s.steps.some((p) => p.links.some((l) => onScreens.has(l)))).map((s) => s.id)]
}

export function makeChatTwin(kept: ChatKept, { now, next, save, tell }: TwinClock, billing: Billing, designs: Designs, sub: (at: Where) => string, helper: Helper = unreachable) {
  const callOf = (turn: number) => `turn-call-${turn}`
  const holdOf = (at: Where, turn: number) => chatReceiptId(`project:${at.org}/${at.project}`, callOf(turn))
  const talkOf = (at: Where) => kept.talks[at.project] ?? initial

  const apply = (at: Where, event: Event, by: Sender): Conversation | undefined => {
    const c = talkOf(at)
    if (!enabled(c, event, by)) return undefined
    kept.talks[at.project] = step(c, event, by)
    save()
    tell(sub(at), `event: frame\ndata: ${JSON.stringify({ frame: { seq: next(), state: {} } })}\n\n`)
    return kept.talks[at.project]
  }

  const settled = (at: Where, t: Turn, used: boolean) => billing.settle(t.who, holdOf(at, t.id), used)

  const answered = (at: Where, t: Turn, script: Script) => {
    if (script.kind === "fail") {
      apply(at, { type: "giveUp", turn: t.id, why: script.why }, "Helper")
      return settled(at, t, false)
    }
    if (script.kind === "question") {
      apply(at, { type: "askBack", turn: t.id, reply: script.reply }, "Helper")
      return settled(at, t, false)
    }
    const { change } = script
    const { screens, stories } = touchedBy(designs.shown(at).design, change)
    if (!changesSomething(screens, stories)) {
      apply(at, { type: "askBack", turn: t.id, reply: "The design is unchanged." }, "Helper")
      return settled(at, t, false)
    }
    const reply = change.summary.trim() === "" ? "Changed the design." : change.summary.trim()
    const answer: Event = { type: "answer", turn: t.id, change: JSON.stringify(change), base: 0, reply, screens, stories, comments: t.comments }
    if (apply(at, answer, "Helper") === undefined) {
      apply(at, { type: "giveUp", turn: t.id, why: "Unreachable" }, "Helper")
      return settled(at, t, false)
    }
    const landed = designs.land(at, { ...change, comments: t.comments }, t.who)
    apply(at, { type: "land", turn: t.id, revision: landed?.revision ?? -1, screens: [...(landed?.screens ?? [])], stories: [...(landed?.stories ?? [])] }, "Design")
    settled(at, t, landed !== undefined)
  }

  const run = (at: Where) => {
    const c = talkOf(at)
    if (!c.busy) return
    const t = c.current
    if (t.phase === "Reserving") {
      const why = billing.hold(t.who, holdOf(at, t.id), t.modelSize)
      apply(at, { type: "decide", turn: t.id, granted: why === "NoReason", refusal: why }, "Billing")
      return later(at)
    }
    if (t.phase !== "Asked") return
    const { doc, comments, design } = designs.shown(at)
    const call = callOf(t.id)
    const began = now()
    apply(at, { type: "open", turn: t.id, call, request: "", began }, "Helper")
    const script = helper({ turn: t, doc, design, comments: comments.filter((x) => t.comments.includes(x.id)), draft: kept.drafts[`${at.project}/${t.id}`] })
    const ending = script.kind === "fail" ? "Failed" : "Answered"
    const usage = { input: 1200, output: script.kind === "fail" ? 0 : 300, cached: 0 }
    apply(at, { type: "record", turn: t.id, call, ending, response: "", ...usage, began, ended: began }, "Helper")
    kept.calls.push({ call, org: at.org, project: at.project, trace: sendTrace(at.project, t.id), phase: ending, size: t.modelSize, whose: t.who, openedAt: began, data: { attempts: 1, usage: { ...usage, buyerCostMicro: weightOf(t.modelSize) / 5 }, ended: began }, asked: t.text, answered: script.kind === "change" ? script.change.summary : script.kind === "question" ? script.reply : "" })
    answered(at, t, script)
    later(at)
  }

  const later = (at: Where) => {
    void Promise.resolve().then(() => run(at))
  }

  const sent = (at: Where, input: Record<string, unknown>, who: Person): Conversation | undefined => {
    const size = sizes.find((each) => each === input.size)
    const cause = text(input.cause) || "Message"
    if (size === undefined || !causes.has(cause)) return undefined
    const shown = designs.shown(at)
    const comments = numbers(input.comments)
    if (comments.some((id) => !shown.comments.some((c) => c.id === id && c.state === "Open"))) return undefined
    const story = cause === "Message" ? 0 : typeof input.story === "number" ? input.story : 0
    if (cause === "StoryEdit" && !isRecord(input.draft)) return undefined
    const event = { type: "send", who: who.id, text: text(input.text).trim(), modelSize: size, cause, story, comments, scope: scopeOf(shown.doc, shown.comments, comments) } as Event
    const after = apply(at, event, "Person")
    if (after === undefined) return undefined
    if (cause === "StoryEdit") kept.drafts[`${at.project}/${after.next - 1}`] = input.draft
    later(at)
    return after
  }

  const ended = (at: Where, turn: number, how: "stop" | "cancel") => {
    const t = talkOf(at)
    const was = t.busy && t.current.id === turn ? t.current : undefined
    const after = apply(at, { type: how, turn }, "Person")
    if (after !== undefined && was !== undefined) {
      settled(at, was, false)
      later(at)
    }
    return after
  }

  const chatTool = (tool: string, input: Record<string, unknown>, who: Person, at: Where): Conversation | undefined => {
    if (tool === "chat_readConversation") {
      const talk = talkOf(at)
      return { ...talk, done: talk.done.slice(typeof input.since === "number" ? input.since : 0) }
    }
    if (tool === "chat_send") return sent(at, input, who)
    if (tool === "chat_stop") return ended(at, typeof input.turn === "number" ? input.turn : 0, "stop")
    if (tool === "chat_cancel") return ended(at, typeof input.turn === "number" ? input.turn : 0, "cancel")
    return undefined
  }

  const prompted = (at: Where, who: Person, words: string) => {
    if (apply(at, { type: "prompt", who: who.id, text: words }, "Projects") !== undefined) later(at)
  }

  const ready = (at: Where, active: boolean) => {
    if (apply(at, { type: "projectReady", active }, "Projects")?.busy) later(at)
  }

  return { chatTool, prompted, ready }
}
