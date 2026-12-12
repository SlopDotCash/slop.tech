// spec/review/index.md, "Story: Comment and approve as a client"; spec/chat/index.md, "Story: Talk to one chat per project"

export interface PreviewPosition {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

interface PreviewPickerProps {
  readonly label: string
  readonly onPick: (position: PreviewPosition) => void
  readonly onCancel?: () => void
}

const focusPicker = (node: HTMLButtonElement | null) => node?.focus()
const percent = (offset: number, size: number) => size > 0 ? Math.max(0, Math.min(100, Math.round(offset * 100 / size))) : 50

export function PreviewPicker({ label, onPick, onCancel }: PreviewPickerProps) {
  return (
    <button
      type="button"
      ref={onCancel ? focusPicker : undefined}
      className="absolute inset-0 z-30 cursor-crosshair focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      aria-label={label}
      onKeyDown={(event) => { if (event.key === "Escape") onCancel?.() }}
      onClick={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect()
        onPick({
          x: event.detail ? percent(event.clientX - bounds.left, bounds.width) : 50,
          y: event.detail ? percent(event.clientY - bounds.top, bounds.height) : 50,
          width: Math.round(bounds.width),
          height: Math.round(bounds.height),
        })
      }}
    />
  )
}
