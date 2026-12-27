// spec/review/index.md, "Story: Comment and approve as a client"; spec/chat/index.md, "Story: Talk to one chat per project"
import { useState } from "react"

export interface PreviewPosition {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

interface PreviewPickerProps {
  readonly label: string
  readonly onPick: (position: PreviewPosition) => void
  readonly onCancel: () => void
}

const focusPicker = (node: HTMLButtonElement | null) => node?.focus()
const percent = (offset: number, size: number) => size > 0 ? Math.max(0, Math.min(100, Math.round(offset * 100 / size))) : 50

export function PreviewPicker({ label, onPick, onCancel }: PreviewPickerProps) {
  const [point, setPoint] = useState({ x: 50, y: 50 })
  const hint = "Arrow keys move 5%, Shift + arrow moves 1%. Enter places, Esc cancels."
  return (
    <button
      type="button"
      ref={focusPicker}
      className="group absolute inset-0 z-30 cursor-crosshair focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      aria-label={label}
      aria-description={hint}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault()
          onCancel()
          return
        }
        const dx = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0
        const dy = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0
        if (!dx && !dy) return
        event.preventDefault()
        const step = event.shiftKey ? 1 : 5
        setPoint(({ x, y }) => ({ x: percent(x + dx * step, 100), y: percent(y + dy * step, 100) }))
      }}
      onClick={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect()
        onPick({
          x: event.detail ? percent(event.clientX - bounds.left, bounds.width) : point.x,
          y: event.detail ? percent(event.clientY - bounds.top, bounds.height) : point.y,
          width: Math.round(bounds.width),
          height: Math.round(bounds.height),
        })
      }}
    >
      <span aria-hidden="true" className="pointer-events-none absolute size-4 -translate-1/2 rounded-full border-2 border-background bg-primary opacity-0 shadow-sm ring-2 ring-foreground group-focus-visible:opacity-100"
        style={{ left: `${point.x}%`, top: `${point.y}%` }} />
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-2 mx-auto w-fit rounded-md bg-background px-2 py-1 text-xs text-foreground opacity-0 shadow-sm group-focus-visible:opacity-100"
        style={point.y > 50 ? { top: "4%" } : { bottom: "4%" }}>{hint}</span>
      <span className="sr-only" aria-live="polite" aria-atomic="true">{point.x}% from the left, {point.y}% from the top</span>
    </button>
  )
}
