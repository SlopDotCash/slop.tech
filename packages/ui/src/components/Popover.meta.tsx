import { expect, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { Button } from "./Button.tsx";
import { PopoverClose, PopoverContent, type PopoverProps, PopoverTrigger } from "./Popover.tsx";

const children = (
  <>
    <PopoverTrigger asChild>
      <Button variant="outline">Billing cap</Button>
    </PopoverTrigger>
    <PopoverContent aria-label="Billing cap details">
      <div className="flex flex-col gap-3">
        <p className="text-sm font-medium">Cap set to $100 / month</p>
        <PopoverClose asChild>
          <Button variant="ghost" size="sm">Done</Button>
        </PopoverClose>
      </div>
    </PopoverContent>
  </>
);

export const meta: ComponentMeta<PopoverProps> = {
  args: { children },
  examples: {
    Open: { defaultOpen: true },
  },
  decorator: (Story) => <div className="pb-32">{Story()}</div>,
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);
      const trigger = canvas.getByRole("button", { name: "Billing cap" });
      await expect(trigger.getAttribute("aria-expanded")).toBe("false");
      await userEvent.click(trigger);
      await expect(trigger.getAttribute("aria-expanded")).toBe("true");
      await expect(canvas.getByRole("dialog", { name: "Billing cap details" })).toBeTruthy();
      await userEvent.keyboard("{Escape}");
      await expect(canvas.queryByRole("dialog")).toBeNull();
      await expect(document.activeElement).toBe(trigger);
      await userEvent.click(trigger);
      const done = canvas.getByRole("button", { name: "Done" });
      done.focus();
      await userEvent.keyboard("{Escape}");
      await expect(canvas.queryByRole("dialog")).toBeNull();
      await expect(document.activeElement).toBe(trigger);
    },
  },
};
