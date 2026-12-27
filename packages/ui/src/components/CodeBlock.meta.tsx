import { expect, userEvent, waitFor, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { CodeBlockProps } from "./CodeBlock.tsx";

const sampleCode = [
  "export async function deploy(env: string) {",
  "  const target = `https://${env}.slop.tech`;",
  "  return { status: \"live\", target };",
  "}",
].join("\n");

export const meta: ComponentMeta<CodeBlockProps> = {
  args: {
    code: sampleCode,
    filename: "apps/web/deploy.ts",
    language: "ts",
    showLineNumbers: true,
  },
  examples: {
    Command: {
      code: "git clone https://slop.tech/acme/beacon.git",
      filename: undefined,
      language: undefined,
      showLineNumbers: false,
    },
    Wrapped: { wrap: true },
  },
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);
      await expect(canvas.getByText("apps/web/deploy.ts")).toBeTruthy();
      const copy = canvas.getByRole("button", { name: "Copy code" });
      await userEvent.click(copy);
      await waitFor(() => expect(copy.getAttribute("data-copied")).toBe("true"));
      await expect(await navigator.clipboard.readText()).toBe(sampleCode);
    },
  },
};
