import { expect, fn, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { ToastProps } from "./Toast.tsx";

const onDismiss = fn();

export const meta: ComponentMeta<ToastProps> = {
  args: {
    title: "Production deployed",
    description: "v14 is live on beacon.slop.tech",
    onDismiss,
  },
  examples: {
    Info: { variant: "info", title: "Preview building" },
    Success: { variant: "success", title: "Secret saved" },
    Warning: { variant: "warning", title: "Cap reached", description: "New builds are paused." },
    Danger: { variant: "danger", title: "Deploy failed", description: "Migration timed out." },
  },
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      onDismiss.mockClear();
      const canvas = within(canvasElement);
      await expect(canvas.getByRole("status").textContent).toContain("Production deployed");
      await userEvent.click(canvas.getByRole("button", { name: "Dismiss notification" }));
      await expect(onDismiss).toHaveBeenCalledTimes(1);
    },
    Danger: ({ canvasElement }: { canvasElement: HTMLElement }) =>
      expect(within(canvasElement).getByRole("alert").textContent).toContain("Deploy failed"),
  },
};
