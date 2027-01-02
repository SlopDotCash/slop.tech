import { expect, test } from "vitest";
import { attachmentPreviewSrc, type PromptAttachment } from "../src/attachments.ts";

const image = (over: Partial<PromptAttachment>): PromptAttachment => ({
  id: "att-1", name: "photo.png", mimeType: "image/png", kind: "Image", bytes: 12,
  content: "iVBORw0KGgo=", encoding: "base64", ...over,
});

test("base64 and image data URL previews are unchanged", () => {
  expect(attachmentPreviewSrc(image({}))).toBe("data:image/png;base64,iVBORw0KGgo=");
  expect(attachmentPreviewSrc(image({ content: "data:image/png;base64,iVBORw0KGgo=" })))
    .toBe("data:image/png;base64,iVBORw0KGgo=");
});

test("non-image data URLs and utf8 raster content have no preview", () => {
  expect(attachmentPreviewSrc(image({ content: "data:text/html;base64,PHNjcmlwdD4=" }))).toBeUndefined();
  expect(attachmentPreviewSrc(image({ content: "not base64", encoding: "utf8" }))).toBeUndefined();
});
