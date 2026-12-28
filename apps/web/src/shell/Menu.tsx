import { cn, focusMenuItem } from "@repo/ui"
import { type ComponentProps, type ReactNode, useId, useRef } from "react"
import { Link } from "../Link.tsx"

interface MenuProps {
  readonly label: string
  readonly button: ReactNode
  readonly buttonClassName?: string
  readonly side: "left" | "right"
  readonly children: ReactNode
  readonly onOpenChange?: (open: boolean) => void
}

export function Menu({ label, button, buttonClassName, side, children, onOpenChange }: MenuProps) {
  const id = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        popoverTarget={id}
        aria-label={label}
        aria-haspopup="menu"
        className={cn("inline-flex min-w-0 items-center gap-1 rounded-md hover:bg-muted", buttonClassName)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
          const panel = menuRef.current
          if (!panel) return
          event.preventDefault()
          if (!panel.matches(":popover-open")) event.currentTarget.click()
          focusMenuItem(panel, event.key === "ArrowUp" ? "End" : "Home")
        }}
      >
        {button}
      </button>
      <div
        ref={menuRef}
        id={id}
        popover="auto"
        onToggle={(event) => {
          const open = event.newState === "open"
          if (open && document.activeElement === triggerRef.current) focusMenuItem(event.currentTarget, "Home")
          onOpenChange?.(open)
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" || event.key === "Tab") {
            if (event.key === "Escape" || event.shiftKey) event.preventDefault()
            event.currentTarget.hidePopover()
            triggerRef.current?.focus()
          } else if (event.key === " " && event.target instanceof HTMLAnchorElement) {
            event.preventDefault()
            event.target.click()
          } else if (focusMenuItem(event.currentTarget, event.key)) event.preventDefault()
        }}
        role="menu"
        aria-label={label}
        className={cn(
          "fixed inset-auto top-14 m-0 hidden max-w-[calc(100vw-1rem)] min-w-52 flex-col rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md open:flex",
          side === "right" ? "right-2" : "left-2",
        )}
      >
        {children}
      </div>
    </>
  )
}

const itemClass = "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm text-foreground no-underline hover:bg-muted focus-visible:bg-muted aria-[current=true]:bg-accent aria-[current=true]:font-medium"

export function MenuLink({ className, ...props }: ComponentProps<typeof Link>) {
  return <Link role="menuitem" tabIndex={-1} className={cn(itemClass, className)} {...props} />
}

export function MenuButton({ className, onClick, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      className={cn(itemClass, className)}
      onClick={(event) => {
        event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover()
        onClick?.(event)
      }}
      {...props}
    />
  )
}
