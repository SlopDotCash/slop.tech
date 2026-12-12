import { cn } from "@repo/ui"

const paths = {
  brand: "M4 6a2 2 0 012-2h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2zM8 10l3 2-3 2M13 14h3",
  plus: "M12 5v14M5 12h14",
  arrow: "M5 12h14M13 6l6 6-6 6",
  back: "M19 12H5M11 6l-6 6 6 6",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  key: "M14 4a6 6 0 11-5.2 9H7v3H4v-3l5-5A6 6 0 0114 4zM16 9h.01",
  down: "M6 9l6 6 6-6",
  close: "M6 6l12 12M18 6L6 18",
  comment: "M4 5h16v11H9l-5 4z",
  pencil: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  undo: "M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-4",
  redo: "M15 14l5-5-5-5M20 9H9a5 5 0 000 10h4",
  up: "M6 15l6-6 6 6",
  link: "M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1",
  history: "M4 12a8 8 0 108-8 8 8 0 00-6 2.7M4 4v4h4M12 8v4l3 2",
  restore: "M4 12a8 8 0 108-8 8 8 0 00-6 2.7M4 4v4h4",
  chat: "M4 5h16v11H9l-5 4z",
  story: "M6 4h12v16l-6-4-6 4z",
  design: "M4 5h16v12H4zM9 21h6M12 17v4",
  app: "M12 3l7 7h-4v6H9v-6H5zM5 20h14",
  check: "M5 12l5 5L19 7",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  people: "M9 11a4 4 0 100-8 4 4 0 000 8zM3 21a6 6 0 0112 0M16 3.5a4 4 0 010 7.5M18 21a6 6 0 00-3-5.2",
  rules: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  share: "M4 12v7h16v-7M12 3v12M7 8l5-5 5 5",
  flag: "M5 21V4h11l-1 4 1 4H5",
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
