import { expect, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { DisclosureProps } from "./Disclosure.tsx";

export const meta: ComponentMeta<DisclosureProps> = {
  args: {
    summary: "Request logs",
    children: <p className="font-mono text-xs text-muted-foreground">GET /api/health 200 12ms</p>,
  },
  examples: {
    Open: { defaultOpen: true },
  },
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);
      const trigger = canvas.getByRole("button", { name: "Request logs" });
      await expect(trigger.getAttribute("aria-expanded")).toBe("false");
      await expect(canvas.queryByRole("region", { name: "Request logs" })).toBeNull();
      await userEvent.click(trigger);
      await expect(trigger.getAttribute("aria-expanded")).toBe("true");
      await expect(canvas.getByRole("region", { name: "Request logs" }).textContent).toContain("GET /api/health");
      await userEvent.click(trigger);
      await expect(trigger.getAttribute("aria-expanded")).toBe("false");
    },
  },
};
