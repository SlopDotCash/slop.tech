import { expect, test } from "vitest";
import { isPromptAttachment, MAX_ATTACHMENT_BYTES } from "../src/attachments.ts";

const note = { id: "att-1", name: "notes.txt", mimeType: "text/plain", kind: "Text", bytes: 12 };

test("well-formed stored attachments still restore", () => {
  expect(isPromptAttachment(note)).toBe(true);
  expect(isPromptAttachment({ ...note, bytes: MAX_ATTACHMENT_BYTES })).toBe(true);
});

test("blank mime, mismatched kind and oversize bytes are rejected", () => {
  expect(isPromptAttachment({ ...note, mimeType: "  " })).toBe(false);
  expect(isPromptAttachment({ ...note, kind: "Image" })).toBe(false);
  expect(isPromptAttachment({ ...note, bytes: MAX_ATTACHMENT_BYTES + 1 })).toBe(false);
});
