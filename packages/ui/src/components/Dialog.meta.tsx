import { expect, screen, userEvent, waitFor } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { Button } from "./Button.tsx";
import { CardFooter } from "./Card.tsx";
import { DialogClose, DialogContent, DialogDescription, type DialogProps, DialogTitle, DialogTrigger } from "./Dialog.tsx";

const children = (
  <>
    <DialogTrigger asChild>
      <Button variant="destructive">Delete</Button>
    </DialogTrigger>
    <DialogContent>
      <DialogTitle>Delete the order?</DialogTitle>
      <DialogDescription>This action cannot be undone.</DialogDescription>
      <CardFooter>
        <DialogClose asChild>
          <Button variant="outline">Keep</Button>
        </DialogClose>
        <Button variant="destructive">Delete</Button>
      </CardFooter>
    </DialogContent>
  </>
);

export const meta: ComponentMeta<DialogProps> = {
  args: { children },
  examples: {
    Open: { defaultOpen: true },
    WithoutDescription: {
      defaultOpen: true,
      children: <DialogContent><DialogTitle>Choose a project</DialogTitle></DialogContent>,
    },
  },
  play: {
    WithoutDescription: async () => {
      const dialog = await screen.findByRole("dialog", { name: "Choose a project" });
      await expect(dialog.hasAttribute("aria-describedby")).toBe(false);
    },
    // spec/identity/index.md, "Story: Sign in and stay signed in"
    // Opened from the keyboard, it takes focus; Escape and the close button dismiss it, and focus goes back to the trigger.
    Default: async () => {
      // Focus goes back a moment after the dialog closes.
      const trigger = screen.getByRole("button", { name: "Delete" });
      trigger.focus();
      await userEvent.keyboard("{Enter}");
      const dialog = await screen.findByRole("dialog", { name: "Delete the order?" });
      await expect(dialog.contains(document.activeElement)).toBe(true);
      await expect(dialog.getAttribute("aria-describedby")).toBeTruthy();
      await expect(dialog.getAttribute("aria-describedby")).toBe(screen.getByText("This action cannot be undone.").id);
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect([screen.queryByRole("dialog"), document.activeElement]).toEqual([null, trigger]));
      await userEvent.click(trigger);
      await userEvent.click(await screen.findByRole("button", { name: "Close" }));
      await waitFor(() => expect([screen.queryByRole("dialog"), document.activeElement]).toEqual([null, trigger]));
    },
  },
};
