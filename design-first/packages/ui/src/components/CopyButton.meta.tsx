import { expect, fn, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { CopyButtonProps } from "./CopyButton.tsx";

const onCopy = fn();

export const meta: ComponentMeta<CopyButtonProps> = {
  args: { value: "pnpm cli deploy", onCopy },
  examples: {
    WithLabel: { showLabel: true, variant: "outline" },
  },
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      onCopy.mockClear();
      const canvas = within(canvasElement);
      const button = canvas.getByRole("button", { name: "Copy" });
      await userEvent.click(button);
      await expect(button.getAttribute("data-copied")).toBe("true");
      await expect(button.getAttribute("aria-label")).toBe("Copied");
      await expect(canvas.getByRole("status").textContent).toBe("Copied");
      await expect(onCopy).toHaveBeenCalledWith("pnpm cli deploy");
      await userEvent.tab();
      await expect(button.getAttribute("data-copied")).toBe("false");
    },
  },
};
