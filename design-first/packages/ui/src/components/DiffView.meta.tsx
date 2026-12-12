import { expect, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { DiffViewProps } from "./DiffView.tsx";

const sampleDiff = [
  "@@ -12,4 +12,5 @@ export const policy = {",
  "   idleMinutes: 15,",
  "-  keepDays: 7,",
  "+  keepDays: 14,",
  "+  warmSpare: true,",
  " };",
].join("\n");

export const meta: ComponentMeta<DiffViewProps> = {
  args: {
    filename: "spec/containers/policy.ts",
    diff: sampleDiff,
    showLineNumbers: true,
  },
  examples: {
    WithoutLineNumbers: { showLineNumbers: false },
  },
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);
      await expect(canvas.getByText("spec/containers/policy.ts")).toBeTruthy();
      await expect(canvas.getByLabelText("2 added")).toBeTruthy();
      await expect(canvas.getByLabelText("1 removed")).toBeTruthy();
      await expect(canvasElement.querySelectorAll('[data-diff-type="add"]')).toHaveLength(2);
      await expect(canvasElement.querySelectorAll('[data-diff-type="del"]')).toHaveLength(1);
    },
  },
};
