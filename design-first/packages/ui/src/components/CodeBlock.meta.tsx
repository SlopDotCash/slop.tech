import { expect, userEvent, waitFor, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { CodeBlockProps } from "./CodeBlock.tsx";

const sampleCode = [
  "pure def canBook(table: Table, guests: int): bool =",
  "  guests > 0 and guests <= table.seats and not(table.booked)",
].join("\n");

export const meta: ComponentMeta<CodeBlockProps> = {
  args: {
    code: sampleCode,
    filename: "Formal model",
    language: undefined,
    showLineNumbers: true,
  },
  examples: {
    Command: {
      code: "pure def lawABookingFits(table: Table): bool = table.guests <= table.seats",
      filename: undefined,
      language: undefined,
      showLineNumbers: false,
    },
    Wrapped: { wrap: true },
  },
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);
      await expect(canvas.getByText("Formal model")).toBeTruthy();
      const copy = canvas.getByRole("button", { name: "Copy code" });
      await userEvent.click(copy);
      await waitFor(() => expect(copy.getAttribute("data-copied")).toBe("true"));
      await expect(await navigator.clipboard.readText()).toBe(sampleCode);
    },
  },
};
