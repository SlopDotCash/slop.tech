import { expect, fireEvent, fn, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { FileUploadProps } from "./FileUpload.tsx";

const onFilesChange = fn();

const dropFiles = (input: HTMLInputElement, ...files: File[]) => {
  const dataTransfer = new DataTransfer();
  for (const file of files) dataTransfer.items.add(file);
  return fireEvent(input, Object.assign(new Event("drop", { bubbles: true, cancelable: true }), { dataTransfer }));
};

export const meta: ComponentMeta<FileUploadProps> = {
  args: {
    accept: ".p8,.p12,.json",
    label: "Upload signing key",
    hint: "Accepts .p8, .p12, or .json",
    onFilesChange,
  },
  examples: {
    Multiple: { multiple: true, label: "Upload assets", accept: "image/*, application/pdf", hint: "Images and PDFs" },
    PlayServiceAccount: { accept: ".json", label: "Choose Play service account JSON", hint: "JSON files only" },
    WithLimit: { maxSizeBytes: 16 },
  },
  play: {
    // spec/builds/index.md, "Story: Build for every screen"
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
    // spec/builds/index.md, "Story: Build for every screen"
    PlayServiceAccount: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      onFilesChange.mockClear();
      const canvas = within(canvasElement);
      const input = canvas.getByLabelText<HTMLInputElement>(/Choose Play service account JSON/);
      const wrongKey = new File(["KEYDATA"], "private.p8", { type: "application/json" });
      await dropFiles(input, wrongKey);
      const error = await canvas.findByRole("alert");
      await expect(error.textContent).toContain(".json");
      await expect(input.getAttribute("aria-describedby")).toBe(error.id);
      await expect(input.getAttribute("aria-invalid")).toBe("true");
      await expect(onFilesChange).not.toHaveBeenCalled();
      const wrongFile = new File(["{}"], "service.json.txt");
      await userEvent.upload(input, wrongFile, { applyAccept: false });
      await expect(canvas.getByRole("alert").textContent).toContain("service.json.txt");
      await expect(onFilesChange).not.toHaveBeenCalled();
      const account = new File(["{}"], "service.JSON");
      const second = new File(["{}"], "another.json");
      await dropFiles(input, account, second);
      await expect(canvas.getByRole("alert").textContent).toContain("one file");
      await expect(onFilesChange).not.toHaveBeenCalled();
      await dropFiles(input, account);
      await expect(await canvas.findByText(account.name)).toBeTruthy();
      await expect(onFilesChange).toHaveBeenCalledTimes(1);
      await expect(onFilesChange).toHaveBeenCalledWith([account]);
      await expect(canvas.queryByRole("alert")).toBeNull();
      await expect(input.hasAttribute("aria-invalid")).toBe(false);
      await expect(input.hasAttribute("aria-describedby")).toBe(false);
      await dropFiles(input, second, account);
      await expect(canvas.getByText(account.name)).toBeTruthy();
      await expect(canvas.queryByText(second.name)).toBeNull();
      await expect(onFilesChange).toHaveBeenCalledTimes(1);
    },
    Multiple: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      onFilesChange.mockClear();
      const canvas = within(canvasElement);
      const input = canvas.getByLabelText<HTMLInputElement>(/Upload assets/);
      const image = new File(["image"], "photo.png", { type: "image/png" });
      const pdf = new File(["pdf"], "report.pdf", { type: "application/pdf" });
      const text = new File(["text"], "report.txt", { type: "text/plain" });
      await dropFiles(input, image, text);
      await expect((await canvas.findByRole("alert")).textContent).toContain(text.name);
      await expect(onFilesChange).not.toHaveBeenCalled();
      await dropFiles(input, image, pdf);
      await expect(await canvas.findByText(pdf.name)).toBeTruthy();
      await expect(onFilesChange).toHaveBeenCalledWith([image, pdf]);
    },
    WithLimit: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      onFilesChange.mockClear();
      const canvas = within(canvasElement);
      const input = canvas.getByLabelText<HTMLInputElement>(/Upload signing key/);
      const bigFile = new File(["01234567890123456789"], "large.p12", { type: "application/x-pkcs12" });
      await userEvent.upload(input, bigFile);
      await expect(canvas.getByRole("alert").textContent).toContain("large.p12");
      await expect(onFilesChange).not.toHaveBeenCalled();
      const atLimit = new File(["0123456789abcdef"], "accepted.p12");
      await userEvent.upload(input, atLimit);
      await expect(onFilesChange).toHaveBeenCalledWith([atLimit]);
      await expect(canvas.queryByRole("alert")).toBeNull();
      await dropFiles(input, bigFile);
      await expect((await canvas.findByRole("alert")).textContent).toContain(bigFile.name);
      await expect(onFilesChange).toHaveBeenCalledTimes(1);
      await expect(canvas.getByText(atLimit.name)).toBeTruthy();
    },
    Error: ({ canvasElement }: { canvasElement: HTMLElement }) =>
      expect(within(canvasElement).getByLabelText(/Upload signing key/).getAttribute("aria-invalid")).toBe("true"),
  },
};
