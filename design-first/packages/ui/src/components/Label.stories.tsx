import { expect, fn, userEvent, within } from "storybook/test";
import { Input } from "./Input.tsx";
import { Label } from "./Label.tsx";
import { Switch } from "./Switch.tsx";

export default { title: "Ui/Label", component: Label };

const checked = fn();

/** A label names the control it wraps, which no value of `children` derived from its type shows. */
export const Default = {
  args: { children: <><Switch onCheckedChange={checked} />Advanced mode</> },
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    checked.mockClear();
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole("switch", { name: "Advanced mode" });
    await userEvent.click(canvas.getByText("Advanced mode"));
    await expect(toggle.getAttribute("aria-checked")).toBe("true");
    toggle.focus();
    await userEvent.keyboard(" ");
    await expect(toggle.getAttribute("aria-checked")).toBe("false");
    await expect(checked.mock.calls).toEqual([[true], [false]]);
  },
};

export const WithInput = {
  args: { htmlFor: "quantity", children: <>Quantity<Input id="quantity" /></> },
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("Quantity"));
    await userEvent.keyboard("12");
    await expect(canvas.getByRole<HTMLInputElement>("textbox", { name: "Quantity" }).value).toBe("12");
  },
};
