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
const onOpenChange = fn();

const actions = (disabled: boolean) => (
  <>
    <DropdownMenuTrigger asChild>
      <Button variant="outline">Actions</Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start">
      <DropdownMenuLabel>Environment</DropdownMenuLabel>
      <DropdownMenuCheckboxItem checked disabled={disabled}>Production</DropdownMenuCheckboxItem>
      <DropdownMenuItem disabled={disabled} onSelect={onSelect}>Roll back</DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" disabled={disabled}>Stop service</DropdownMenuItem>
    </DropdownMenuContent>
  </>
);

export const meta: ComponentMeta<DropdownMenuProps> = {
  args: { children: actions(false), onOpenChange },
  examples: {
    Open: { defaultOpen: true },
    Unavailable: { children: actions(true) },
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
      const menu = canvas.getByRole("menu");
      await expect(menu).toBeTruthy();
      onOpenChange.mockClear();
      await userEvent.click(canvas.getByText("Environment"));
      await expect(canvas.getByRole("menu")).toBe(menu);
      await expect(onOpenChange).not.toHaveBeenCalled();
      await userEvent.keyboard("{Escape}");
      await expect(canvas.queryByRole("menu")).toBeNull();
      await expect(document.activeElement).toBe(trigger);
      const next = document.createElement("button");
      next.textContent = "Continue";
      canvasElement.append(next);
      try {
        await userEvent.keyboard("{ArrowUp}");
        await expect(document.activeElement).toBe(canvas.getByRole("menuitem", { name: "Stop service" }));
        await userEvent.tab({ shift: true });
        await expect(canvas.queryByRole("menu")).toBeNull();
        await expect(document.activeElement).toBe(trigger);
        await userEvent.keyboard("{ArrowDown}");
        await expect(document.activeElement).toBe(canvas.getByRole("menuitemcheckbox", { name: "Production" }));
        await userEvent.tab();
        await expect(canvas.queryByRole("menu")).toBeNull();
        await expect(document.activeElement).toBe(next);
        await userEvent.click(trigger);
        await expect(canvas.getByRole("menu")).toBeTruthy();
        onOpenChange.mockClear();
        await userEvent.click(next);
        await expect(onOpenChange).toHaveBeenCalledTimes(1);
        await expect(onOpenChange).toHaveBeenCalledWith(false);
        await expect(canvas.queryByRole("menu")).toBeNull();
        await expect(document.activeElement).toBe(next);
        await expect(onSelect).toHaveBeenCalledTimes(1);
      } finally {
        next.remove();
      }
    },
    Unavailable: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);
      const trigger = canvas.getByRole("button", { name: "Actions" });
      const previous = document.createElement("button");
      previous.textContent = "Previous";
      canvasElement.prepend(previous);
      try {
        trigger.focus();
        await userEvent.keyboard("{ArrowDown}");
        await expect(canvas.getByRole("menu")).toBeTruthy();
        await expect(document.activeElement).toBe(trigger);
        await userEvent.keyboard("{Escape}");
        await expect(canvas.queryByRole("menu")).toBeNull();
        await expect(document.activeElement).toBe(trigger);
        await userEvent.keyboard("{ArrowUp}");
        await expect(canvas.getByRole("menu")).toBeTruthy();
        await userEvent.tab({ shift: true });
        await expect(canvas.queryByRole("menu")).toBeNull();
        await expect(document.activeElement).toBe(previous);
      } finally {
        previous.remove();
      }
    },
  },
};
