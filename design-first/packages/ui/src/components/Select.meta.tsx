import { expect, fn, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { SelectOption, type SelectProps } from "./Select.tsx";

const onValueChange = fn();

export const meta: ComponentMeta<SelectProps> = {
  args: {
    "aria-label": "Target platform",
    defaultValue: "web",
    onValueChange,
    children: (
      <>
        <SelectOption value="web">Web</SelectOption>
        <SelectOption value="ios">iOS</SelectOption>
        <SelectOption value="android">Android</SelectOption>
      </>
    ),
  },
  examples: {
    WithPlaceholder: { defaultValue: "", placeholder: "Choose a platform" },
  },
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      onValueChange.mockClear();
      const select = within(canvasElement).getByRole<HTMLSelectElement>("combobox", { name: "Target platform" });
      await expect(select.value).toBe("web");
      await userEvent.selectOptions(select, "ios");
      await expect(select.value).toBe("ios");
      await expect(onValueChange).toHaveBeenCalledWith("ios");
    },
    Error: ({ canvasElement }: { canvasElement: HTMLElement }) =>
      expect(within(canvasElement).getByRole("combobox", { name: "Target platform" }).getAttribute("aria-invalid")).toBe("true"),
  },
};
