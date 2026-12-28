import { expect, fn, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { Button } from "./Button.tsx";
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  type DropdownMenuProps,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./DropdownMenu.tsx";

const onSelect = fn();
const onOpenChange = fn();

const children = (
  <>
    <DropdownMenuTrigger asChild>
      <Button variant="outline">Actions</Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start">
      <DropdownMenuLabel>Environment</DropdownMenuLabel>
      <DropdownMenuItem>Production</DropdownMenuItem>
      <DropdownMenuItem onSelect={onSelect}>Roll back</DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive">Stop service</DropdownMenuItem>
    </DropdownMenuContent>
  </>
);

export const meta: ComponentMeta<DropdownMenuProps> = {
  args: { children, onOpenChange },
  examples: {
    Open: { defaultOpen: true },
  },
  decorator: (Story) => (
    <div role="region" aria-label="Actions panel" className="h-48 overflow-auto">
      <div className="pb-52">{Story()}</div>
    </div>
  ),
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      onSelect.mockClear();
      const canvas = within(canvasElement);
      const trigger = canvas.getByRole("button", { name: "Actions" });
      trigger.focus();
      await userEvent.keyboard("{ArrowDown}");
      const firstItem = canvas.getByRole("menuitem", { name: "Production" });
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
      await userEvent.click(trigger);
      const menu = canvas.getByRole("menu");
      const box = menu.getBoundingClientRect();
      await expect(box.top).toBeGreaterThanOrEqual(0);
      await expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
      menu.dispatchEvent(new Event("scroll"));
      await expect(canvas.getByRole("menu")).toBe(menu);
      const panel = canvas.getByRole("region", { name: "Actions panel" });
      panel.dispatchEvent(new Event("scroll"));
      await expect(canvas.getByRole("menu")).toBe(menu);
      if ("happyDOM" in window) {
        await userEvent.keyboard("{Escape}");
      } else {
        const top = trigger.getBoundingClientRect().top;
        panel.scrollTop = 12;
        await expect(trigger.getBoundingClientRect().top).toBeLessThan(top);
      }
      await expect(canvas.findByRole("button", { name: "Actions", expanded: false })).resolves.toBe(trigger);
      await expect(canvas.queryByRole("menu")).toBeNull();
      panel.scrollTop = 0;
      trigger.focus();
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
        await expect(document.activeElement).toBe(canvas.getByRole("menuitem", { name: "Production" }));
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
  },
};
