// spec/web/index.md, "Story: Work on the design on its canvas"; spec/web/index.md, "A card shows its project's name, when it last changed and where it is in its life"
import { cn } from "@repo/ui"
import type { ScreenView } from "../../design.vibe"

export function Thumb({ view, className = "h-16" }: { readonly view: ScreenView | undefined; readonly className?: string }) {
  return (
    <span aria-hidden className={cn("relative block w-full overflow-hidden rounded-sm border border-border bg-background", className)}>
      {view === undefined ? null : (
        <iframe
          tabIndex={-1}
          title=""
          sandbox=""
          srcDoc={view.html}
          className="pointer-events-none absolute top-0 left-0 h-[400%] w-[400%] origin-top-left scale-25"
        />
      )}
    </span>
  )
}
