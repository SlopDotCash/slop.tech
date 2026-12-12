import { expect, fn, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { SwitchProps } from "./Switch.tsx";

const onCheckedChange = fn();

export const meta: ComponentMeta<SwitchProps> = {
  args: { "aria-label": "Advanced mode", onCheckedChange },
  examples: {
    Checked: { defaultChecked: true },
  },
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      onCheckedChange.mockClear();
      const control = within(canvasElement).getByRole("switch", { name: "Advanced mode" });
      await expect(control.getAttribute("aria-checked")).toBe("false");
      await userEvent.click(control);
      await expect(control.getAttribute("aria-checked")).toBe("true");
      control.focus();
      await userEvent.keyboard(" ");
      await expect(control.getAttribute("aria-checked")).toBe("false");
      await expect(onCheckedChange.mock.calls).toEqual([[true], [false]]);
    },
    Error: ({ canvasElement }: { canvasElement: HTMLElement }) =>
      expect(within(canvasElement).getByRole("switch", { name: "Advanced mode" }).getAttribute("aria-invalid")).toBe("true"),
  },
};
