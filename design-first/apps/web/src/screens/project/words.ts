// spec/web/index.md, "Domain says where the app's domain stands in one of four words, and while staff took the published app down, that it is paused"; spec/web/index.md, "A delete says which steps and stories went with it"; spec/web/index.md, "A screen is reached when a chain of clicks from the first screen leads to it, and Stories flags a story with a part on a screen nothing leads to"; spec/design/index.md, "Story: Undo, redo and restore"
import type { Comment } from "../../../gen/design.effect.vibe"
import type { Account } from "../../../gen/billing.effect.vibe"
import { pointUnits } from "../../../gen/billing__prices.ts"
import type { Turn, Why } from "../../../gen/chat.ts"
import type { Size } from "../../../gen/models__sizes.ts"
import { creditsLeft, type DomainSaid, type Offer, type Protection, unreached } from "../../../gen/web.effect.vibe"
import { updateAppIsPaid } from "../../../gen/hosting.ts"
import { type HistoryEntry, leadsOf, type ScreenView, type Shown, type ShownElement, type Version } from "../../design.vibe"

export const domainWords: Readonly<Record<DomainSaid, readonly [string, "neutral" | "info" | "success" | "warning" | "danger"]>> = {
  NoDomainYet: ["No domain yet", "neutral"],
  SaysSettingUp: ["Setting up", "info"],
  SaysActive: ["Active", "success"],
  SaysNeedsAttention: ["Needs attention", "warning"],
  SaysDisconnecting: ["Disconnecting", "neutral"],
  SaysPausedWhileTakenDown: ["Paused while the app is taken down", "danger"],
}

const quoted = (text: string) => `"${text}"`

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export function partName(element: ShownElement | undefined): string {
  if (element === undefined) return "a part that was removed"
  const label = element.label || element.words
  if (label === "") return `the ${element.kind}`
  if (element.kind === "text") return quoted(label)
  return element.kind === "heading" ? `the heading ${quoted(label)}` : `the ${label} ${element.kind}`
}

export const elementIn = (screens: ReadonlyArray<ScreenView>, id: number): ShownElement | undefined =>
  screens.flatMap((s) => s.elements).find((e) => e.id === id)

const listed = (items: ReadonlyArray<string>) =>
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1) ?? ""}`

export function lostScreens(before: Shown, after: Shown): ReadonlyArray<string> {
  const was = new Set(unreached(before.view.doc, leadsOf(before.view.doc, before.screens)))
  const now = unreached(after.view.doc, leadsOf(after.view.doc, after.screens)).filter((id) => !was.has(id))
  return after.view.doc.screens.filter((s) => now.includes(s.id)).map((s) => s.name)
}

export function removedSaid(name: string, steps: ReadonlyArray<string>, stories: ReadonlyArray<string>, lost: ReadonlyArray<string> = []): string {
  const went = [...steps.map((s) => `the step '${s}'`), ...stories.map((s) => `the story '${s}'`)]
  const removed = capital(went.length === 0 ? `Removed ${name}` : `Removed ${name} and ${listed(went)}`)
  return lost.length === 0 ? removed : `${removed}. Nothing leads to ${listed(lost.map((s) => `the ${s} screen`))} now`
}

export type Namer = (who: string) => string

export function historySaid(entry: HistoryEntry, nameOf: Namer): string {
  switch (entry.why) {
    case "Started":
      return "Started the design"
    case "Copied":
      return "Copied from another project"
    case "Sent":
    case "Deleted":
    case "Edited":
    case "Restored":
    case "StoryEdited":
      return versionSaid(entry, nameOf)
  }
}

export interface Person {
  readonly key: string
  readonly name: string
}

const nameIn = (people: ReadonlyArray<Person>, who: string): string | undefined => people.find((person) => person.key === who)?.name

export const authorSaid = (comment: Pick<Comment, "author" | "visitor">, viewer: string, people: ReadonlyArray<Person>): string | undefined =>
  comment.visitor ? `from ${comment.author}` : comment.author === viewer ? undefined : `from ${nameIn(people, comment.author) ?? "another editor"}`

export const whenSaid = (at: number | undefined): string => (at === undefined ? "" : new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }))

export function versionSaid(version: Version, nameOf: Namer): string {
  return `${nameOf(version.who)} ${version.note === "" ? "changed the design" : version.note}`
}

export function undoneSaid(kind: "undo" | "redo", version: Version | undefined, nameOf: Namer): string {
  const note = version?.note ?? ""
  const name = version === undefined ? "You" : nameOf(version.who)
  const whose = name === "You" ? "" : ` ${name}'s change`
  if (note.startsWith("deleted ")) {
    const part = note.slice("deleted ".length)
    return kind === "undo" ? `Brought back ${part}${name === "You" ? "" : `, which ${name} deleted`}` : `Removed ${part} again`
  }
  if (note === "") return kind === "undo" ? `Took back${whose === "" ? " the last change" : whose}` : `Made${whose === "" ? " the change" : whose} again`
  return kind === "undo" ? `Took back${whose}: ${note}` : `Made${whose} again: ${note}`
}


export const sizeHints: Readonly<Record<Size, string>> = {
  Normal: "GPT-6.2 Sol for everyday work.",
  High: "GPT-6.3 Astra for difficult work.",
}

export const pointAmount = (units: number): string => {
  const value = units / pointUnits
  const places = value > 0 && value < 0.01 ? 7 : 2
  return `${value.toLocaleString("en-US", { maximumFractionDigits: places })} ${units === pointUnits ? "point" : "points"}`
}

export const usesSaid = (units: number): string => `Est. ${pointAmount(units)}`

export function turnUsage(receipt: (call: string) => number | undefined, turn: Pick<Turn, "who" | "calls">, viewer: string): string {
  if (turn.who !== viewer) return "Another editor’s usage"
  let total = 0
  for (const call of turn.calls) {
    const used = receipt(call)
    if (used === undefined) return "Receipt pending"
    total += used
  }
  return `${pointAmount(total)} used`
}

export const leftSaid = (cents: number): string => `${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })} points left`

export function offerSaid(offer: Offer, account: Account, _size: Size): string | undefined {
  switch (offer) {
    case "SendIt":
      return undefined
    case "CallsInUse":
      return account.usages.some((usage) => usage.pending) ? "Waiting for a provider receipt before more paid work can start." : "Your remaining points are in use right now"
    case "AccountClosed":
      return "Your account is closed, so nothing can be sent"
    case "TooFewAtThisSize":
    case "NoCallsLeft":
      return `${capital(leftSaid(creditsLeft(account)))}. Each request needs enough points for its current provider quote.`
  }
}

export const whySaid: Readonly<Record<Exclude<Why, "NoReason">, string>> = {
  OutOfCalls: "You don't have enough points left for this, so nothing was started.",
  NotOnPlan: "That size is on paid plans, so nothing was started.",
  Closed: "Your account is closed, so nothing was started.",
  Unreachable: "slop.tech couldn't reach the design helper, so nothing changed. Any provider usage still counts.",
  Busy: "Our helpers are busy right now. Any provider usage still counts. Try again in a minute.",
  Malformed: "That didn't work. Any provider usage still counts. Try again.",
  DroppedIds: "That didn't work. Any provider usage still counts. Try again.",
  OutOfScope: "That didn't work. Any provider usage still counts. Try again.",
  NotAsWritten: "That didn't work. Any provider usage still counts. Try again.",
  Overtaken: "The design changed while this was being written, so nothing changed. Any provider usage still counts. Try again.",
}

export function endedSaid(turn: Pick<Turn, "phase" | "why" | "repairs">): string | undefined {
  switch (turn.phase) {
    case "Failed":
      if (turn.why === "OutOfCalls" && turn.repairs > 0) return "There weren’t enough points for a repair. Only the first attempt’s usage counts."
      return turn.why === "NoReason" ? whySaid.Malformed : whySaid[turn.why]
    case "Stopped":
      return "Stopped."
    case "Cancelled":
      return "Taken back before it started."
    case "AskedBack":
    case "Applied":
    case "Queued":
    case "Reserving":
    case "Asked":
    case "Applying":
      return undefined
  }
}

export const senderSaid = (who: string, viewer: string, people: ReadonlyArray<Person>): string => (who === viewer ? "You" : nameIn(people, who) ?? "Another editor")

export const namerOf = (viewer: string, people: ReadonlyArray<Person>): Namer => (who) => senderSaid(who, viewer, people)

export const roomSaid = (bytes: number): string => (bytes >= 1_073_741_824 ? `${(bytes / 1_073_741_824).toLocaleString("en-US")} GiB` : `${(bytes / 1_048_576).toLocaleString("en-US")} MiB`)

const protectionWords: Readonly<Record<Exclude<Protection, "Protected" | "NothingToPress">, string>> = {
  PublishToProtect: "Publish to turn on the newest sign-in protection.",
  UpdateToProtect: "Update app to turn on the newest sign-in protection.",
}

export const protectionSaid = (protection: Exclude<Protection, "Protected" | "NothingToPress">, updatePaid: boolean): string =>
  protection === "UpdateToProtect" && updatePaid ? `${protectionWords[protection]} ${updateAppIsPaid}` : protectionWords[protection]
