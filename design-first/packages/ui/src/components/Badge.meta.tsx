import type { ComponentMeta } from "vibestack/stories";
import type { BadgeProps } from "./Badge.tsx";

export const meta: ComponentMeta<BadgeProps> = {
  args: { children: "Live", dot: true },
  examples: {
    Neutral: { variant: "neutral", children: "Idle", dot: false },
    Info: { variant: "info", children: "Checking", dot: true },
    Success: { variant: "success", children: "Live", dot: true },
    Warning: { variant: "warning", children: "Paused", dot: true },
    Danger: { variant: "danger", children: "Failed", dot: true },
  },
};
