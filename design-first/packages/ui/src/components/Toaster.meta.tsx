import { expect, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { useToast } from "../lib/toast.ts";
import { Button } from "./Button.tsx";
import { type ToasterProps, ToastProvider } from "./Toaster.tsx";

function DemoTrigger() {
  const { toast } = useToast();
  return (
    <Button
      variant="outline"
      onClick={() => toast({ title: "Key rotated", variant: "success" })}
    >
      Trigger toast
    </Button>
  );
}

export const meta: ComponentMeta<ToasterProps> = {
  args: {
    position: "bottom-right",
  },
  examples: {
    Static: {
      toasts: [
        { id: "1", title: "Export ready", description: "beacon-export.tar.gz", variant: "info" },
        { id: "2", title: "Wallet empty", variant: "warning" },
      ],
    },
  },
  decorator: (Story) => (
    <ToastProvider>
      <div className="min-h-32 p-4">
        <DemoTrigger />
        {Story()}
      </div>
    </ToastProvider>
  ),
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);
      await userEvent.click(canvas.getByRole("button", { name: "Trigger toast" }));
      const region = canvas.getByRole("region", { name: "Notifications" });
      await expect(within(region).getByRole("status").textContent).toContain("Key rotated");
      await userEvent.click(within(region).getByRole("button", { name: "Dismiss notification" }));
      await expect(within(region).queryByRole("status")).toBeNull();
    },
  },
};
