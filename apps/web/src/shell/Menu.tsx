import { cn } from "@repo/ui"
import { type ComponentProps, type ReactNode, useId } from "react"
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
  return (
    <>
      <button type="button" popoverTarget={id} aria-label={label} aria-haspopup="menu" className={cn("inline-flex min-w-0 items-center gap-1 rounded-md hover:bg-muted", buttonClassName)}>
        {button}
      </button>
      <div
        id={id}
        popover="auto"
        onToggle={(event) => onOpenChange?.(event.newState === "open")}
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

const itemClass = "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm text-foreground no-underline hover:bg-muted aria-[current=true]:bg-accent aria-[current=true]:font-medium"

export function MenuLink({ className, ...props }: ComponentProps<typeof Link>) {
  return <Link role="menuitem" className={cn(itemClass, className)} {...props} />
}

export function MenuButton({ className, onClick, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      role="menuitem"
      className={cn(itemClass, className)}
      onClick={(event) => {
        event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover()
        onClick?.(event)
      }}
      {...props}
    />
  )
}

export const MenuSeparator = () => <hr className="my-1 border-border" />
