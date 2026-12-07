// spec/web/index.md, "A delete says which steps and stories went with it"; spec/design/index.md, "Story: Undo, redo and restore"
import type { ScreenView, ShownElement, Version } from "../../design.vibe"

const quoted = (text: string) => `"${text}"`

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export function partName(element: ShownElement | undefined): string {
  if (element === undefined) return "a part that was removed"
  const label = element.label || element.words
  if (label === "") return `the ${element.kind}`
  return element.kind === "text" ? quoted(label) : `the ${label} ${element.kind}`
}

export const elementIn = (screens: ReadonlyArray<ScreenView>, id: number): ShownElement | undefined =>
  screens.flatMap((s) => s.elements).find((e) => e.id === id)

const listed = (items: ReadonlyArray<string>) =>
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1) ?? ""}`

export function removedSaid(name: string, steps: ReadonlyArray<string>, stories: ReadonlyArray<string>): string {
  const went = [...steps.map((s) => `the step '${s}'`), ...stories.map((s) => `the story '${s}'`)]
  return capital(went.length === 0 ? `Removed ${name}` : `Removed ${name} and ${listed(went)}`)
}

export function versionSaid(version: Version, viewer: string): string {
  const mine = version.who === viewer
  if (version.note === "") return mine ? "Your last change" : "Another editor's last change"
  return `${mine ? "You" : "Another editor"} ${version.note}`
}

export function undoneSaid(kind: "undo" | "redo", version: Version | undefined): string {
  const note = version?.note ?? ""
  if (note.startsWith("deleted ")) {
    const part = note.slice("deleted ".length)
    return kind === "undo" ? `Brought back ${part}` : `Removed ${part} again`
  }
  if (note === "") return kind === "undo" ? "Took back the last change" : "Made the change again"
  return kind === "undo" ? `Took back: ${note}` : `Made again: ${note}`
}

