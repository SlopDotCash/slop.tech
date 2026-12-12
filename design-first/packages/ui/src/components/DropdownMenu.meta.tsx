import { expect, fn, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { Button } from "./Button.tsx";
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  type DropdownMenuProps,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./DropdownMenu.tsx";

const onSelect = fn();

const children = (
  <>
    <DropdownMenuTrigger asChild>
      <Button variant="outline">Actions</Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start">
      <DropdownMenuLabel>Environment</DropdownMenuLabel>
      <DropdownMenuCheckboxItem checked>Production</DropdownMenuCheckboxItem>
      <DropdownMenuItem onSelect={onSelect}>Roll back</DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive">Stop service</DropdownMenuItem>
    </DropdownMenuContent>
  </>
);

export const meta: ComponentMeta<DropdownMenuProps> = {
  args: { children },
  examples: {
    Open: { defaultOpen: true },
  },
  decorator: (Story) => <div className="pb-44">{Story()}</div>,
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      onSelect.mockClear();
      const canvas = within(canvasElement);
      const trigger = canvas.getByRole("button", { name: "Actions" });
      trigger.focus();
      await userEvent.keyboard("{ArrowDown}");
      const firstItem = canvas.getByRole("menuitemcheckbox", { name: "Production" });
      const secondItem = canvas.getByRole("menuitem", { name: "Roll back" });
      await expect(document.activeElement).toBe(firstItem);
      await userEvent.keyboard("{ArrowDown}");
      await expect(document.activeElement).toBe(secondItem);
      await userEvent.keyboard("{Enter}");
      await expect(onSelect).toHaveBeenCalledTimes(1);
      await expect(canvas.queryByRole("menu")).toBeNull();
      await expect(document.activeElement).toBe(trigger);
      await userEvent.click(trigger);
      await expect(canvas.getByRole("menu")).toBeTruthy();
      await userEvent.keyboard("{Escape}");
      await expect(canvas.queryByRole("menu")).toBeNull();
      await expect(document.activeElement).toBe(trigger);
    },
  },
};
