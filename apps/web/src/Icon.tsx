import { cn } from "@repo/ui"

const paths = {
  chat: "M4 5h16v11H9l-5 4z",
  doc: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  design: "M4 5h16v12H4zM9 21h6M12 17v4",
  ship: "M12 3l7 7h-4v6H9v-6H5zM5 20h14",
  agents: "M12 4a3 3 0 110 6 3 3 0 010-6zM5 20c0-3.3 3.1-6 7-6s7 2.7 7 6",
  team: "M8 5a3 3 0 110 6 3 3 0 010-6zM2 20c0-3 2.7-5.5 6-5.5S14 17 14 20M17 6a2.5 2.5 0 110 5M16 14.6c3 .3 6 2.4 6 5.4",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  plus: "M12 5v14M5 12h14",
  down: "M6 9l6 6 6-6",
  x: "M6 6l12 12M18 6L6 18",
  cycle: "M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0114-3l3 4M20 15a8.5 8.5 0 01-14 3l-3-4",
  pending: "M12 5a7 7 0 110 14 7 7 0 010-14",
  undo: "M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12h-2",
  check: "M5 12l5 5 9-10",
  arrow: "M5 12h14M13 6l6 6-6 6",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  menu: "M4 7h16M4 12h16M4 17h16",
  desktop: "M3 5h18v11H3zM8 20h8M12 16v4",
  globe: "M12 3a9 9 0 110 18 9 9 0 010-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  key: "M14 4a6 6 0 11-5.2 9H7v3H4v-3l5-5A6 6 0 0114 4zM16 9h.01",
  bell: "M6 16V11a6 6 0 1112 0v5l2 2H4zM10 21h4",
  pause: "M8 5v14M16 5v14",
  stop: "M6.5 6.5h11v11h-11z",
  shield: "M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z",
  cloud: "M7 18a4 4 0 01-.6-7.96A6 6 0 0118 9.5 4.25 4.25 0 0117.5 18z",
  apple: "M12 7.5c-2.2-1.6-6.5-.9-6.5 4 0 4 2.6 8 4.6 8 .9 0 1.2-.5 1.9-.5s1 .5 1.9.5c2 0 4.6-4 4.6-8 0-4.9-4.3-5.6-6.5-4zM12 7.5c0-2 1-3.5 3-4",
  android: "M5 17a7 7 0 0114 0zM8.5 5.5l2 3.5M15.5 5.5l-2 3.5M9.5 13.5h.01M14.5 13.5h.01",
  paperclip: "M21.44 11.05l-8.49 8.49a5.5 5.5 0 01-7.78-7.78l8.49-8.49a3.5 3.5 0 014.95 4.95l-8.49 8.49a1.5 1.5 0 01-2.12-2.12l7.78-7.78",
} as const

export type IconName = "brand" | keyof typeof paths

export interface IconProps {
  readonly name: IconName
  readonly className?: string
}

export function Icon({ name, className }: IconProps) {
  const filled = name === "stop"
  return (
    <svg
      aria-hidden
      viewBox={name === "brand" ? "0 0 64 64" : "0 0 24 24"}
      className={cn("size-4 shrink-0", className)}
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === "brand" ? <use href="/icon.svg#brand" /> : <path d={paths[name]} />}
    </svg>
  )
}
