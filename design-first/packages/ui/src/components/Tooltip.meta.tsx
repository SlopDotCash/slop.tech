import { expect, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { Button } from "./Button.tsx";
import { TooltipContent, type TooltipProps, TooltipTrigger } from "./Tooltip.tsx";

const children = (
  <>
    <TooltipTrigger asChild>
      <Button variant="outline">Sleep container</Button>
    </TooltipTrigger>
    <TooltipContent>Snapshots memory and stops billing</TooltipContent>
  </>
);

export const meta: ComponentMeta<TooltipProps> = {
  args: { children },
  examples: {
    Open: { defaultOpen: true },
  },
  decorator: (Story) => <div className="p-10">{Story()}</div>,
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);
      const trigger = canvas.getByRole("button", { name: "Sleep container" });
      await expect(canvas.queryByRole("tooltip")).toBeNull();
      trigger.focus();
      const tip = await canvas.findByRole("tooltip");
      await expect(tip.textContent).toBe("Snapshots memory and stops billing");
      await expect(trigger.getAttribute("aria-describedby")).toBe(tip.id);
      await userEvent.keyboard("{Escape}");
      await expect(canvas.queryByRole("tooltip")).toBeNull();
    },
  },
};
