import { expect, fn, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { FileUploadProps } from "./FileUpload.tsx";

const onFilesChange = fn();

export const meta: ComponentMeta<FileUploadProps> = {
  args: {
    accept: ".p8,.p12,.json",
    label: "Upload signing key",
    hint: "Accepts .p8, .p12, or .json",
    onFilesChange,
  },
  examples: {
    Multiple: { multiple: true, label: "Upload assets" },
    WithLimit: { maxSizeBytes: 16 },
  },
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      onFilesChange.mockClear();
      const canvas = within(canvasElement);
      const input = canvas.getByLabelText<HTMLInputElement>(/Upload signing key/);
      const keyFile = new File(["KEYDATA"], "AuthKey_AB12CD34.p8", { type: "application/octet-stream" });
      await userEvent.upload(input, keyFile);
      await expect(canvas.getByText("AuthKey_AB12CD34.p8")).toBeTruthy();
      await expect(onFilesChange).toHaveBeenCalledTimes(1);
      await userEvent.click(canvas.getByRole("button", { name: "Remove AuthKey_AB12CD34.p8" }));
      await expect(canvas.queryByText("AuthKey_AB12CD34.p8")).toBeNull();
    },
    WithLimit: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);
      const input = canvas.getByLabelText<HTMLInputElement>(/Upload signing key/);
      const bigFile = new File(["01234567890123456789"], "large.p12", { type: "application/x-pkcs12" });
      await userEvent.upload(input, bigFile);
      await expect(canvas.getByRole("alert").textContent).toContain("large.p12");
    },
    Error: ({ canvasElement }: { canvasElement: HTMLElement }) =>
      expect(within(canvasElement).getByLabelText(/Upload signing key/).getAttribute("aria-invalid")).toBe("true"),
  },
};
