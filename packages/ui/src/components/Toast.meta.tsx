import { expect, fn, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { ToastProps } from "./Toast.tsx";

const onDismiss = fn();

export const meta: ComponentMeta<ToastProps> = {
  args: {
    title: "Published",
    description: "Version 2 is live on book-club.slop.tech",
    onDismiss,
  },
  examples: {
    Info: { variant: "info", title: "Building the app" },
    Success: { variant: "success", title: "Renamed to Book Club" },
    Warning: { variant: "warning", title: "1 call left", description: "Choose a plan to keep designing." },
    Danger: { variant: "danger", title: "Something went wrong", description: "No calls were used. Try again." },
  },
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      onDismiss.mockClear();
      const canvas = within(canvasElement);
      await expect(canvas.getByRole("status").textContent).toContain("Published");
      await userEvent.click(canvas.getByRole("button", { name: "Dismiss notification" }));
      await expect(onDismiss).toHaveBeenCalledTimes(1);
    },
    Danger: ({ canvasElement }: { canvasElement: HTMLElement }) =>
      expect(within(canvasElement).getByRole("alert").textContent).toContain("Something went wrong"),
  },
};
