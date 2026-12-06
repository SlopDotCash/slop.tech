import { cn } from "@repo/ui"

const paths = {
  brand: "M4 6a2 2 0 012-2h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2zM8 10l3 2-3 2M13 14h3",
  plus: "M12 5v14M5 12h14",
  arrow: "M5 12h14M13 6l6 6-6 6",
  back: "M19 12H5M11 6l-6 6 6 6",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  key: "M14 4a6 6 0 11-5.2 9H7v3H4v-3l5-5A6 6 0 0114 4zM16 9h.01",
} as const

export type IconName = keyof typeof paths

export interface IconProps {
  readonly name: IconName
  readonly className?: string
}

export function Icon({ name, className }: IconProps) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={cn("size-4 shrink-0", className)} fill="none" stroke="currentColor" strokeWidth={name === "more" ? 3 : 1.75} strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  )
}
