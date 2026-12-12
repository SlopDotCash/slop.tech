import { expect, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { AccordionContent, AccordionItem, type AccordionProps, AccordionTrigger } from "./Accordion.tsx";

const children = (
  <>
    <AccordionItem value="machines">
      <AccordionTrigger>Machines</AccordionTrigger>
      <AccordionContent>Idle machines sleep after 15 minutes.</AccordionContent>
    </AccordionItem>
    <AccordionItem value="secrets">
      <AccordionTrigger>Secrets</AccordionTrigger>
      <AccordionContent>Stored encrypted per environment.</AccordionContent>
    </AccordionItem>
  </>
);

export const meta: ComponentMeta<AccordionProps> = {
  args: { defaultValue: "machines", children },
  examples: {
    Multiple: { type: "multiple", defaultValue: ["machines", "secrets"] },
  },
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);
      const first = canvas.getByRole("button", { name: "Machines" });
      const second = canvas.getByRole("button", { name: "Secrets" });
      await expect(first.getAttribute("aria-expanded")).toBe("true");
      await expect(second.getAttribute("aria-expanded")).toBe("false");
      first.focus();
      await userEvent.keyboard("{ArrowDown}");
      await expect(document.activeElement).toBe(second);
      await userEvent.keyboard("{Enter}");
      await expect(first.getAttribute("aria-expanded")).toBe("false");
      await expect(second.getAttribute("aria-expanded")).toBe("true");
      await expect(canvas.getByRole("region", { name: "Secrets" }).textContent).toContain("Stored encrypted");
    },
  },
};
